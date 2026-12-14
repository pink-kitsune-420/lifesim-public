// node --import tsx scripts/rig-bend-audit.mjs [--verify] [--cycles] [profile ...]
// No character, account or save state is read.
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Ray } from 'three';
import { getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { bandProbe as bendProbe } from './rig-band-probe.mjs';
import { profiles, runFixture } from './rig-audit-fixture.mjs';

// Cast through the hinge and four offset sections in the frame halfway
// between thigh and shin. Preserve every hit in mm. A folded wall can
// return more than two hits and must not masquerade as a thick knee.
function sections(rig, skin) {
  const { bones, boneInverses } = skin.skeleton;
  const t = new Vector3(),
    q = new Quaternion();
  function sampler(left) {
    const id = bones.findIndex((b) => b.name === (left ? 'lShin' : 'rShin'));
    const knee = bones[id],
      thigh = bones[id - 1];
    const center = new Vector3().setFromMatrixPosition(boneInverses[id].clone().invert());
    const h = new Vector3().setFromMatrixPosition(boneInverses[id - 1].clone().invert());
    const sh = new Vector3().setFromMatrixPosition(boneInverses[id + 1].clone().invert());
    const span = Math.min(h.distanceTo(center), sh.distanceTo(center));
    const parts = ['torso_skin', 'thigh', 'shin'];
    const triangles = [],
      lookup = [];
    for (const role of parts) {
      const obj = rig.root.getObjectByName(role);
      if (!obj) continue;
      const g = obj.geometry,
        ref = g.attributes.position;
      const idx = role === 'torso_skin' ? getUniversalHumanAsset().torsoTris : g.index.array;
      const remap = new Map();
      for (let i = 0; i < idx.length; i += 3) {
        const face = [idx[i], idx[i + 1], idx[i + 2]];
        if (!face.some((v) => (left ? ref.getX(v) > 0 : ref.getX(v) < 0) && Math.abs(ref.getY(v) - center.y) < span * 0.29)) continue;
        const pts = [];
        for (const v of face) {
          if (!remap.has(v)) {
            const p = { obj, v, base: new Vector3().fromBufferAttribute(ref, v), point: new Vector3() };
            lookup.push(p);
            remap.set(v, p);
          }
          pts.push(remap.get(v).point);
        }
        triangles.push({ a: pts[0], b: pts[1], c: pts[2], role });
      }
    }
    const middle = new Quaternion(),
      ray = new Ray(),
      p = new Vector3();
    function read(bind = false) {
      if (bind) {
        p.copy(center);
        middle.identity();
        for (const v of lookup) v.point.copy(v.base).sub(center);
      } else {
        knee.getWorldPosition(p);
        thigh.getWorldQuaternion(middle).slerp(knee.getWorldQuaternion(q), 0.5).invert();
        for (const { point, v, obj } of lookup) obj.getVertexPosition(v, point).applyMatrix4(obj.matrixWorld).sub(p).applyQuaternion(middle);
      }
      function sectionAt(x, y) {
        ray.origin.set(x, y, -0.6);
        ray.direction.set(0, 0, 1);
        const skin = [],
          cloth = [];
        for (const { a, b, c, role } of triangles) {
          if (x > Math.max(a.x, b.x, c.x) || x < Math.min(a.x, b.x, c.x) || y > Math.max(a.y, b.y, c.y) || y < Math.min(a.y, b.y, c.y)) continue;
          const hit = ray.intersectTriangle(a, b, c, false, t);
          if (hit) (role === 'torso_skin' ? skin : cloth).push(+(hit.z * 1000).toFixed(2));
        }
        const unique = (a) => a.sort((a, b) => a - b).filter((v, i) => !i || v - a[i - 1] > 0.005);
        return { skin: unique(skin), cloth: unique(cloth) };
      }
      return [sectionAt(0, 0), sectionAt(-0.017, 0), sectionAt(0.017, 0), sectionAt(0, -0.025), sectionAt(0, 0.025)];
    }
    return read;
  }
  const l = sampler(true),
    r = sampler(false);
  return (bind) => ({ left: l(bind), right: r(bind) });
}

function soleSampler(torso) {
  const points = [[], []],
    v = new Vector3();
  const { position, skinIndex } = torso.geometry.attributes;
  const { bones } = torso.skeleton;
  for (let i = 0; i < position.count; i++) {
    const bone = bones[skinIndex.getX(i)].name;
    if (/^[lr](Foot|Toe)/.test(bone)) points[Number(bone.startsWith('r'))].push(i);
  }
  assert(points.every((a) => a.length));
  return (bind) =>
    points.map((indices) => {
      let min = Infinity;
      for (const i of indices) {
        if (bind) v.fromBufferAttribute(position, i);
        else torso.getVertexPosition(i, v).applyMatrix4(torso.matrixWorld);
        min = Math.min(min, v.y);
      }
      return Math.round(1000 * min);
    });
}

const verify = process.argv.includes('--verify');
const cycles = process.argv.includes('--cycles');
const names = process.argv.slice(2).filter((x) => x !== '--verify' && x !== '--cycles');
const failures = [];
for (const name of names.length ? names : Object.keys(profiles)) {
  runFixture(
    name,
    (rig, torso) => {
      const measure = bendProbe(rig, torso),
        readKnees = sections(rig, torso),
        readSoles = soleSampler(torso);
      let rest;
      let sample = 0;
      return (pose, step, bind = false, cycle = 0) => {
        const joints = readKnees(bind),
          floorMm = readSoles(bind);
        const rows = ['left', 'right'].map((side) => joints[side][0].skin);
        const widths = rows.map((hits) => (hits.length === 2 ? hits[1] - hits[0] : null));
        if (bind) {
          assert(widths.every((w) => w > 0));
          rest = widths;
        }
        const ratio = widths.map((w, i) => (w === null ? null : Number((w / rest[i]).toFixed(4))));
        const result = measure(bind);
        const row = { name, sample: sample++, cycle, pose, step, ...result, ratio, floorMm, ...joints };
        console.log(JSON.stringify(row));
        if (!verify) return;
        const check = (ok, reason) => {
          if (!ok) failures.push({ name, sample: row.sample, cycle, pose, step, reason });
        };
        const { skin, visible, kneeCloth } = result.counts;
        check(!skin, 'skin crossing');
        check(!visible, 'exposed crossing');
        check(!kneeCloth, 'panel at knee');
        check(!result.counts.cloth, 'panel crossing');
        check(!result.counts.mixed, 'skin to cloth');
        check(
          ratio.every((n) => n >= 0.6 && n <= 1.15),
          'hinge section',
        );
        if (pose === 'sit-couch-relax' && step === 34) {
          check(
            ratio.every((n) => n >= 0.85),
            'seated section',
          );
          check(
            floorMm.every((y) => Math.abs(y) <= 10),
            'sole height',
          );
        }
      };
    },
    cycles ? { cycles: 2, everyFrame: true } : {},
  );
}
if (failures.length) {
  for (const failure of failures) console.error(JSON.stringify(failure));
  process.exitCode = 1;
}
