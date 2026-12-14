// node --import tsx scripts/rig-lift-audit.mjs [--steps=44] [--verify]
// Keep the original (including masked) upper-body pairs. Evaluate the
// fitted top against each of the four longitudinal rails and three solid
// case/buckle envelopes used by studio-strap.test. Also check the full
// webbing against the fitted top, including the gaps between longitudinal
// rails. This is a discrete surface check. For digits, also run
// rig-hand-audit.mjs. All actors here are clothed synthetic adults.
import assert from 'node:assert/strict';
import { createTriangleCrossingTest } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
import { bandProbe } from './rig-band-probe.mjs';
import { Vector3 as V, Box3, Ray, Triangle, Quaternion } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec, handlingProfile } from '../packages/bundled/src/index.ts';
import { buildProceduralAnimeRig } from '../apps/web/src/lib/rig3d/index.ts';
import { strapSteps } from '../apps/web/src/lib/rig3d/strap-contact.ts';
const N = strapSteps + 1;
function inspect(shell, profile) {
  const rail = Array.from({ length: N * 4 }, () => new V());
  const pos = Array.from({ length: shell.geometry.attributes.position.count }, () => new V());
  const tri = new Box3(),
    line = new Ray(),
    end = new V(),
    box = new Box3(),
    face = new Triangle();
  const I = shell.geometry.index.array;
  const { width: w, height: h } = profile;
  const hardware = [
    new Box3(new V(-w * 0.5, 0, -0.0535), new V(w * 0.5, h, 0.0535)),
    ...[-1, 1].map((t) => new Box3().setFromCenterAndSize(new V(t * w * 0.44, h - 0.011, 0), new V(0.032, 0.033, 0.038))),
  ];
  const crosses = createTriangleCrossingTest();
  const sections = Array.from({ length: strapSteps }, () => new Box3());
  const ribbon = new Triangle();
  const boxes = rail.map(() => new Box3());
  const bone = (k) => shell.skeleton.bones[shell.geometry.attributes.skinIndex.getX(k)].name;
  return (bag) => {
    const p = bag.geometry.attributes.position;
    const first = p.count - 4 * N;
    const mat = bag.matrixWorld.clone().invert().multiply(shell.matrixWorld);
    for (let i = 0; i < rail.length; i++) {
      rail[i].fromBufferAttribute(p, first + i);
      if (i >= 4)
        boxes[i]
          .makeEmpty()
          .expandByPoint(rail[i - 4])
          .expandByPoint(rail[i]);
    }
    box.setFromPoints(rail);
    const indices = bag.geometry.index.array;
    const start = indices.length - 24 * strapSteps;
    assert.ok(start >= 0 && first >= 0);
    for (let i = 0; i < strapSteps; i++) {
      const bounds = sections[i].makeEmpty();
      for (let k = 4 * i; k < 4 * i + 8; k++) bounds.expandByPoint(rail[k]);
    }
    for (let j = 0; j < pos.length; j++) shell.getVertexPosition(j, pos[j]).applyMatrix4(mat);
    const covered = [],
      hits = [],
      vol = [];
    for (let i = 0; i < I.length; i += 3) {
      const a = pos[I[i]],
        b = pos[I[i + 1]],
        c = pos[I[i + 2]];
      tri.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      for (let j = 0; j < hardware.length; j++)
        if (hardware[j].intersectsBox(tri) && hardware[j].intersectsTriangle(face.set(a, b, c))) vol.push([j, bone(I[i])]);
      if (!box.intersectsBox(tri)) continue;
      face.set(a, b, c);
      for (let j = 0; j < sections.length; j++) {
        if (!sections[j].intersectsBox(tri)) continue;
        for (let k = 0; k < 8; k++) {
          const index = start + 24 * j + 3 * k;
          const v = indices[index] - first,
            w = indices[index + 1] - first,
            u = indices[index + 2] - first;
          if (Math.min(u, v, w) < 4 * j || Math.max(u, v, w) >= 4 * j + 8) throw Error('Unexpected band topology');
          ribbon.set(rail[v], rail[w], rail[u]);
          if (crosses(face, ribbon)) covered.push([j, k, i / 3, bone(I[i])]);
        }
      }
      for (let j = 4; j < rail.length; j++) {
        if (!tri.intersectsBox(boxes[j])) continue;
        line.origin.copy(rail[j - 4]);
        const l = line.direction.subVectors(rail[j], rail[j - 4]).lengthSq();
        line.direction.normalize();
        if (line.intersectTriangle(a, b, c, false, end) && end.distanceToSquared(rail[j - 4]) <= l)
          hits.push([Math.floor(j / 4) - 1, j % 4, bone(I[i])]);
      }
    }
    const pts = [];
    for (let j = 0; j < rail.length; j += 4)
      pts.push(
        rail[j]
          .clone()
          .lerp(rail[j + 2], 0.5)
          .applyMatrix4(bag.matrixWorld),
      );
    return { hits, vol, pts, covered };
  };
}
const combos = [
  ['left', {}],
  ['right', {}],
  ['right', { heightPct: '87', shoulderPct: '90', upperArmLenPct: '85', forearmLenPct: '115', handPct: '80' }],
  ['left', { heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' }],
  ['parka', {}, 'canvas-tote'],
  ['parka', {}, 'messenger-bag'],
];

const rate = process.argv.slice(2).find((a) => a.startsWith('--steps='));
const Nsteps = rate === undefined ? 44 : Number(rate.slice('--steps='.length));
assert.ok(Number.isInteger(Nsteps) && Nsteps >= 30 && Nsteps <= 360, 'Expected 30 to 360 steps per leg');
const verify = process.argv.includes('--verify');
const totals = { steps: Nsteps, samples: 0, skin: 0, cloth: 0, mixed: 0, visible: 0, webbing: 0, rail: 0, solid: 0, rest: 0 };
const peaks = { gap: 0, bend: 0, shift: 0, turn: 0, aroundElbow: 0, bindChange: 0 };
const record = (key, x) => {
  assert.ok(Number.isFinite(x), key);
  peaks[key] = Math.max(peaks[key], x);
};

// Subtract the moving elbow centre before measuring adjacent samples.
// A branch cut in roll can produce a jump with zero triangle crossings.
function watch(rig, skin, shell, prefix) {
  const entries = [];
  for (const mesh of [skin, shell, rig.root.getObjectByName('jacket_lining')].filter(Boolean)) {
    const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
    const { bones, boneInverses } = mesh.skeleton;
    const joint = bones.findIndex((b) => b.name === prefix + 'Forearm');
    const origin = new V().setFromMatrixPosition(boneInverses[joint].clone().invert());
    for (let i = 0; i < position.count; i++) {
      const primary = skinIndex.getX(i);
      if (primary !== joint && primary !== joint - 1) continue;
      const p = new V().fromBufferAttribute(position, i);
      if (p.distanceTo(origin) > 0.128) continue;
      entries.push({ mesh, i, p, n: new V().fromBufferAttribute(normal, i), w: skinWeight.array.slice(4 * i, 4 * i + 4), previous: new V() });
    }
  }
  assert.ok(entries.length > 0);
  const tmp = new V();
  let started = false;
  return (elbow) => {
    let aroundElbow = 0,
      bindChange = 0,
      edited = 0;
    for (const { mesh, i, p, n, w, previous } of entries) {
      const { position, normal, skinWeight } = mesh.geometry.attributes;
      const point = mesh.getVertexPosition(i, tmp).sub(elbow);
      if (started) aroundElbow = Math.max(aroundElbow, 1000 * point.distanceTo(previous));
      previous.copy(point);
      const offset = tmp.fromBufferAttribute(position, i).distanceTo(p);
      bindChange = Math.max(bindChange, 1000 * offset);
      if (offset || !tmp.fromBufferAttribute(normal, i).equals(n) || w.some((v, j) => v !== skinWeight.getComponent(i, j))) edited++;
    }
    started = true;
    return { aroundElbow, bindChange, edited };
  };
}
const render = resolveArtStyle('semi-realistic-anime').render;
for (const [id, [hand, look, item]] of combos.entries()) {
  const p = item ? handlingProfile(item) : { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
  const rig = buildProceduralAnimeRig(
    {
      ...rigPaletteFromVisualSpec({ topStyle: item ? 'parka' : 'blazer', ...look }, { age: 32, dressState: 'clothed' }),
      handlingBag: { profile: p, stowed: false },
    },
    render,
  );
  try {
    const worn = rig.root.getObjectByName('worn_shoulder_bag'),
      shell = rig.root.getObjectByName('torso_clothing'),
      measure = inspect(shell, p);
    const s = p.hand[0],
      b = (n) => rig.root.getObjectByName(s + n),
      loc = (n) => b(n).getWorldPosition(new V());
    const skin = rig.root.getObjectByName('torso_skin'),
      pairs = bandProbe(rig, skin, true),
      trace = watch(rig, skin, shell, s);
    let time = 0;
    const tick = (dt) => {
      rig.update(dt, (time += dt));
      rig.root.updateMatrixWorld(true);
    };
    for (let j = 1; j <= 4; j++) tick(p.seconds / Nsteps);
    rig.dressing.handle('worn', 0.8, () => {});
    trace(loc('Forearm'));
    let prev = loc('Hand'),
      old = b('Hand').getWorldQuaternion(new Quaternion());
    const round = (r) => Math.round(r * 100) / 100;
    for (let k = 1; k <= Nsteps * 2 + 6; k++) {
      if (k === Nsteps + 7) rig.dressing.decide('return');
      tick(p.seconds / Nsteps);
      const active = worn.visible ? worn : rig.dressing.movingMesh;
      const { hits, vol, pts, covered } = measure(active);
      const elbow = loc('Forearm'),
        wrist = loc('Hand'),
        knuckle = loc('Middle1'),
        bridge = pts[strapSteps / 2],
        palm = wrist.clone().lerp(knuckle, 0.82);
      const bend = (knuckle.clone().sub(wrist).angleTo(wrist.clone().sub(elbow)) * 180) / Math.PI;
      let gap = Infinity,
        L = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = pts[i].clone().sub(pts[i - 1]),
          w = palm.clone().sub(pts[i - 1]);
        gap = Math.min(gap, w.distanceTo(d.clone().multiplyScalar(Math.min(1, Math.max(0, w.dot(d) / d.lengthSq())))));
        L += d.length();
      }
      const world = b('Hand').getWorldQuaternion(new Quaternion());
      const t = Math.min(k, Nsteps, Nsteps * 2 + 6 - k) / Nsteps;

      const { counts, parts } = pairs(false);
      const { aroundElbow, bindChange, edited } = trace(elbow);
      const shift = 1000 * prev.distanceTo(wrist),
        turn = (old.angleTo(world) * 180) / Math.PI;
      const flex = (elbow.clone().sub(loc('UpperArm')).angleTo(wrist.clone().sub(elbow)) * 180) / Math.PI;
      for (const key of ['skin', 'cloth', 'mixed', 'visible']) totals[key] += counts[key];
      totals.samples++;
      totals.webbing += covered.length;
      totals.rail += hits.length;
      totals.solid += vol.length;
      if (k === Nsteps * 2 + 6) totals.rest += edited;
      record('shift', shift);
      record('turn', turn);
      record('bindChange', bindChange);
      record('aroundElbow', aroundElbow);
      // The hand is intentionally away from the loop on approach and retreat.
      // All frames count in the crossing and continuity checks.
      if (t >= 0.25) {
        record('gap', 1000 * gap);
        record('bend', bend);
      }
      console.log(
        JSON.stringify({
          id,
          k,
          t,
          side: p.hand,
          counts,
          parts,
          webbing: covered.length,
          covered,
          rail: hits.length,
          solid: vol.length,
          hits,
          vol,
          gap: round(1000 * gap),
          centre: round(palm.distanceTo(bridge) * 1000),
          length: round(L * 1000),
          flex: round(flex),
          bend: round(bend),
          shift: round(shift),
          turn: round(turn),
          aroundElbow: round(aroundElbow),
          bindChange: round(bindChange),
          edited,
        }),
      );
      prev = wrist;
      old = world;
    }
  } finally {
    rig.dispose();
  }
}
console.error(JSON.stringify({ ...totals, peaks }));
assert.equal(totals.samples, combos.length * (2 * Nsteps + 6));
if (verify) {
  for (const key of ['skin', 'visible', 'rail', 'solid', 'rest', 'webbing']) assert.equal(totals[key], 0, key);
  assert.ok(peaks.gap < 30, 'palm-to-rail gap in mm');
  assert.ok(peaks.bend <= 90.06, 'wrist bend in degrees');
  assert.ok(peaks.shift < 8500 / Nsteps, 'abrupt wrist travel');
  assert.ok(peaks.turn < 2000 / Nsteps, 'abrupt wrist rotation');
  assert.ok(peaks.aroundElbow < 3950 / Nsteps, 'abrupt sleeve or elbow turn');
  assert.ok(peaks.bindChange < 150, 'unstable bind-space inverse');
}
