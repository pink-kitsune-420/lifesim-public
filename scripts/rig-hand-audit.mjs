// Run in Base with node --import tsx scripts/rig-hand-audit.mjs [mode] [--verify] [--dense] [--reach | --grid=80|100|120|arms|coats] [--support=0.8].
// --support runs the placement leg for tote and messenger. Return always puts the loop back on.
// --dense keeps the same action clock at 99 lift steps instead of the usual 44.
// Fixed synthetic adults only. Joint positions are measured in the wrist frame.
import { createStrapProbe } from './rig-strap-probe.mjs';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { resolveArtStyle, rigPaletteFromVisualSpec, BUILTIN_POSES, handlingProfile, sampleShoulderBag } from '../packages/bundled/src/index.ts';
import { buildProceduralAnimeRig } from '../apps/web/src/lib/rig3d/index.ts';
import { inspectMeshQuality, inspectCrossings } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
import { palmFraction } from '../apps/web/src/lib/rig3d/bag-reach.ts';
import { strapSteps } from '../apps/web/src/lib/rig3d/strap-contact.ts';
import { Box3, BufferGeometry, Mesh, Float32BufferAttribute, Vector3, Vector4 } from 'three';
const render = resolveArtStyle('soft-anime-cel').render;
const presets = ['relaxed', 'open', 'wave', 'point', 'pinch', 'cylinder-grip', 'popsicle-hold', 'cup-hold', 'fist', 'peace'];
const flow = [
  'open',
  'fist',
  'open',
  'point',
  'pinch',
  'fist',
  'pinch',
  'cup-hold',
  'peace',
  'fist',
  'relaxed',
  'cylinder-grip',
  'popsicle-hold',
  'wave',
  'relaxed',
];
const sweep = ['open', 'fist', 'pinch', 'cylinder-grip', 'point', 'peace', 'relaxed', 'cup-hold', 'wave', 'popsicle-hold'];
// Pair unequal arm lengths and hand sizes in both directions. These
// four tests supplement the existing hand-scale and gesture fixtures.
const short = { heightPct: '87', shoulderPct: '90', upperArmLenPct: '85', forearmLenPct: '115', handPct: '80' };
const tall = { heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' };
const reach = process.argv.includes('--reach');
const gridArg = process.argv.slice(2).find((x) => x.startsWith('--grid='));
const grid = gridArg?.slice('--grid='.length);
if (gridArg) assert.ok(!reach && ['80', '100', '120', 'arms', 'coats'].includes(grid), 'Choose one grid or --reach.');
// Sweep height and build independently from the arm proportions.
// Keep the small, large and asymmetric fixtures in the default set.
const scaleGrid = [
  [87, 100],
  [96, 100],
  [100, 100],
  [103, 100],
  [106, 100],
  [109, 100],
  [112, 100],
  [114, 100],
  [100, 92],
  [100, 108],
  [114, 90],
  [87, 110],
];
const armGrid = [
  [115, 85],
  [100, 100],
  [85, 115],
  [108, 93],
  [112, 89],
];
// Keep the original grids and detail settings independent of the extra
// coat fixtures. Each new profile carries the same bag on both sides.
const coatLooks = grid === 'coats' ? (await import('./rig-audit-fixture.mjs')).coatProfiles : null;
function gridProfiles() {
  if (coatLooks)
    return ['arms', 'compactHand', 'longHand', 'ample', 'high', 'bust'].flatMap((name) => {
      const look = Object.fromEntries(
        Object.entries({ ...coatLooks[name], topStyle: 'blazer', bottomStyle: 'jeans' }).map(([k, v]) => [k, String(v)]),
      );
      return [look, look];
    });
  if (grid === 'arms')
    return armGrid.flatMap(([up, low]) =>
      [
        [87, 80],
        [100, 100],
        [114, 120],
        [108, 120],
      ].map(([height, hand]) => ({
        heightPct: String(height),
        handPct: String(hand),
        upperArmLenPct: String(up),
        forearmLenPct: String(low),
      })),
    );
  return scaleGrid.map(([height, build]) => ({ heightPct: String(height), buildPct: String(build), handPct: grid }));
}
const profiles = grid
  ? gridProfiles()
  : reach
    ? [short, short, tall, tall]
    : [
        {},
        { handPct: '80', frameBlendPct: '100' },
        { handPct: '120', frameBlendPct: '-100' },
        { upperArmLenPct: '85', forearmLenPct: '115', handPct: '120', armPct: '132' },
      ];
const names = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
const digit = /^[lr](Hand|Index|Middle|Thumb|Ring|Pinky)/;
const loopCount = 4 * (strapSteps + 1);
const verify = process.argv.includes('--verify');
const supportArg = process.argv.slice(2).find((x) => x.startsWith('--support='));
const support = supportArg === undefined ? 0.8 : Number(supportArg.slice('--support='.length));
const deep = process.argv.includes('--dense');
const steps = deep ? 99 : 44;
const requested = process.argv.slice(2).filter((x) => x !== '--verify' && x !== supportArg && x !== '--dense' && x !== '--reach' && x !== gridArg);
if (supportArg)
  assert.ok(supportArg !== '--support=' && (support === 0 || (support >= 0.7 && support <= 1)), 'Expected a floor (0) or height from 0.7 to 1 m.');
const counts = { static: 80, flow: 3600, sweep: 1440, loop: 376, return: 376, tote: 376, messenger: 376 };
const modes = requested.length ? requested : Object.keys(counts);
if (process.env.RIG_HAND_WORKER !== '1' && modes.length >= 2) {
  const self = fileURLToPath(import.meta.url);
  const sharedFlags = [
    ...(verify ? ['--verify'] : []),
    ...(supportArg ? [supportArg] : []),
    ...(deep ? ['--dense'] : []),
    ...(reach ? ['--reach'] : []),
    ...(gridArg ? [gridArg] : []),
  ];
  const workerCount = Math.min(modes.length, Math.max(2, Math.min(6, Math.floor(os.availableParallelism() / 2))));
  const chunks = Array.from({ length: workerCount }, () => []);
  modes.forEach((m, i) => chunks[i % workerCount].push(m));
  let exitCode = 0;
  await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise((resolve) => {
          const child = fork(self, [...sharedFlags, ...chunk], {
            env: { ...process.env, RIG_HAND_WORKER: '1' },
            execArgv: process.execArgv,
            stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
          });
          child.stdout.on('data', (d) => process.stdout.write(d));
          child.stderr.on('data', (d) => process.stderr.write(d));
          child.on('close', (code) => {
            if (code !== 0) exitCode = code || 1;
            resolve();
          });
        }),
    ),
  );
  process.exit(exitCode);
}
const point = new Vector3(),
  normal = new Vector4();

// The rigid case is intentionally separate from the strap/hand probe.
// Hardware triangles can overlap other hardware. Count only hand/case pairs.
function caseProbe(band, handPositions, handIndices) {
  const positions = band.geometry.attributes.position;
  const count = positions.count - loopCount;
  const hardware = Array.from(band.geometry.index.array.slice(0, -24 * strapSteps));
  assert.ok(count > 0 && hardware.length > 0 && hardware.every((id) => id < count));
  const full = new BufferGeometry();
  const combined = new Float32BufferAttribute(new Float32Array(3 * (count + handPositions.count)), 3);
  full.setAttribute('position', combined);
  full.setIndex(handIndices.concat(hardware.map((id) => id + handPositions.count)));
  const mesh = new Mesh(full);
  const caseBox = new Box3();
  const handBox = new Box3();
  const split = handIndices.length / 3;
  return {
    crossings(caseToSkin) {
      caseBox.makeEmpty();
      for (let i = 0; i < count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(caseToSkin);
        point.toArray(combined.array, handPositions.array.length + 3 * i);
        caseBox.expandByPoint(point);
      }
      handBox.setFromBufferAttribute(handPositions);
      if (!caseBox.intersectsBox(handBox)) return 0;
      combined.array.set(handPositions.array);
      combined.needsUpdate = true;
      const { pairs } = inspectCrossings(mesh, Infinity);
      return pairs.filter(([i, j]) => i < split !== j < split).length;
    },
    dispose() {
      full.dispose();
      mesh.material.dispose();
    },
  };
}

function region(skin, side, band) {
  const g = skin.geometry,
    { position, normal: n, skinWeight, skinIndex } = g.attributes,
    s = skin.skeleton;
  const j = (name) => s.bones.findIndex((v) => v.name === side + name);
  const rest = (name) => new Vector3().setFromMatrixPosition(s.boneInverses[j(name)].clone().invert());
  const hand = rest('Hand');
  const across = rest('Pinky1').sub(rest('Index1')).normalize(),
    fwd = rest('Middle1').sub(hand).normalize();
  const palm = across
    .clone()
    .cross(fwd)
    .normalize()
    .multiplyScalar(side === 'l' ? 1 : -1);
  across.crossVectors(fwd, palm).multiplyScalar(side === 'l' ? 1 : -1);
  const local = (v) => [v.dot(across), v.dot(fwd), v.dot(palm)].map((d) => Math.round(1000 * d));
  const ids = [],
    find = new Map(),
    major = [];
  for (let i = 0; i < position.count; i++) {
    let w = 0,
      b = '';
    for (let k = 0; k < 4; k++) {
      const v = skinWeight.getComponent(i, k);
      if (v <= 0 || v < w) continue;
      const name = s.bones[skinIndex.getComponent(i, k)].name;
      if (digit.test(name) && name.startsWith(side)) {
        w = v;
        b = name.slice(1);
      }
    }
    if (b) {
      find.set(i, ids.length);
      ids.push(i);
      major.push(b);
    }
  }
  // Retain every face wholly in the weighted region, including the wrist blend.
  const tris = [],
    I = g.index.array;
  for (let i = 0; i < I.length; i += 3) {
    const v = [find.get(I[i]), find.get(I[i + 1]), find.get(I[i + 2])];
    if (!v.includes(undefined)) tris.push(...v);
  }
  assert.equal(ids.length, 1685);
  assert.equal(tris.length / 3, 3347);
  const geo = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(3 * ids.length), 3),
    nrm = pos.clone();
  geo.setIndex(tris);
  geo.setAttribute('position', pos);
  geo.setAttribute('normal', nrm);
  const tips = names.map((name) => {
    const origin = rest(name + '2'),
      dir = origin
        .clone()
        .sub(rest(name + '1'))
        .normalize();
    const ranked = ids.map((id, i) => [i, point.fromBufferAttribute(position, id).sub(origin).dot(dir)]).filter(([i]) => major[i] === name + '2');
    assert.ok(ranked.length >= 6);
    return ranked
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([i]) => i);
  });
  const combined = new BufferGeometry(),
    mesh = new Mesh(band ? combined : geo);
  const all = new Float32BufferAttribute(new Float32Array(pos.array.length + loopCount * 3), 3);
  if (band) {
    const offset = band.geometry.getAttribute('position').count - loopCount;
    combined.setAttribute('position', all);
    combined.setIndex(tris.concat(Array.from(band.geometry.index.array.slice(-24 * strapSteps), (i) => i - offset + pos.count)));
  }
  const rigid = band && caseProbe(band, pos, tris);
  function sample(active) {
    let hardware = 0,
      gripMm = 0;
    for (const [k, i] of ids.entries()) {
      skin.getVertexPosition(i, point);
      pos.setXYZ(k, point.x, point.y, point.z);
      skin.applyBoneTransform(i, normal.set(n.getX(i), n.getY(i), n.getZ(i), 0)).normalize();
      nrm.setXYZ(k, normal.x, normal.y, normal.z);
    }
    const q = inspectMeshQuality(geo);
    assert.ok(pos.array.every(Number.isFinite) && nrm.array.every(Number.isFinite));
    const inv = s.bones[j('Hand')].matrixWorld.clone().invert().multiply(skin.matrixWorld);
    const tip = tips.map((vs) => {
      const sum = new Vector3();
      for (const i of vs) sum.add(point.fromBufferAttribute(pos, i));
      return local(sum.divideScalar(vs.length).applyMatrix4(inv));
    });
    let lengthMm = 0;
    if (band) {
      assert.ok(active?.visible && active.geometry === band.geometry);
      const ap = active.geometry.attributes.position,
        offset = ap.count - loopCount;
      const mat = skin.matrixWorld.clone().invert().multiply(active.matrixWorld);
      hardware = rigid.crossings(mat);
      const middle = offset + 2 * strapSteps;
      const bridge = new Vector3()
        .fromBufferAttribute(ap, middle)
        .lerp(point.fromBufferAttribute(ap, middle + 2), 0.5)
        .applyMatrix4(active.matrixWorld);
      const anchor = s.bones[j('Hand')].getWorldPosition(new Vector3()).lerp(s.bones[j('Middle1')].getWorldPosition(point), palmFraction);
      gripMm = 1000 * bridge.distanceTo(anchor);
      assert.ok(Number.isFinite(gripMm));
      all.array.set(pos.array);
      const a = new Vector3(),
        b = new Vector3();
      for (let i = 0; i < loopCount; i++) {
        point
          .fromBufferAttribute(ap, offset + i)
          .applyMatrix4(mat)
          .toArray(all.array, pos.array.length + i * 3);
        if (i % 4 === 2) {
          point.lerp(a.fromBufferAttribute(all, pos.count + i - 2), 0.5);
          if (i > 2) lengthMm += b.distanceTo(point) * 1000;
          b.copy(point);
        }
      }
      assert.ok(all.array.every(Number.isFinite));
    }
    const x = inspectCrossings(mesh, Infinity);
    let cross = 0,
      loop = 0,
      mixed = 0;
    for (const pair of x.pairs) {
      if (Math.min(...pair) >= q.triangles) loop++;
      else if (Math.max(...pair) >= q.triangles) mixed++;
      else cross++;
    }
    assert.equal(x.count, cross + loop + mixed);
    return {
      side,
      folded: q.folded,
      slivers: q.slivers,
      dot: q.normalMismatch,
      cross,
      tip,
      ...(band ? { loop, mixed, hardware, gripMm: Math.round(gripMm * 100) / 100, lengthMm: Math.round(lengthMm * 10) / 10 } : {}),
    };
  }
  return {
    sample,
    dispose: () => {
      geo.dispose();
      rigid?.dispose();
      combined.dispose();
      mesh.material.dispose();
    },
  };
}

for (const mode of modes) {
  assert.ok(Object.hasOwn(counts, mode), 'Expected static, flow, sweep, loop, return, tote or messenger.');
  const band = ['loop', 'return', 'tote', 'messenger'].includes(mode);
  const end = mode === 'loop' || (supportArg && mode !== 'return') ? 'place' : 'return';
  const total = {
    reach,
    grid,
    ...(band
      ? {
          support,
          end,
          steps,
          hardware: 0,
          supportedGripMm: 0,
          placedMixed: 0,
          mixedFrames: 0,
          bandFolds: 0,
          bandSlivers: 0,
          longestPct: -100,
          shortestPct: Infinity,
        }
      : {}),
    samples: 0,
    folded: 0,
    cross: 0,
    loop: 0,
    mixed: 0,
    held: 0,
    loadedMotion: 0,
    loadedMixed: 0,
    loadedGripMm: 0,
    transferMotion: 0,
    transferMixed: 0,
    transferGripMm: 0,
    asymmetryMm: 0,
  };
  for (const [id, look] of profiles.entries()) {
    const pal = rigPaletteFromVisualSpec({ topStyle: band ? 'blazer' : 'tee', bottomStyle: 'jeans', ...look }, { age: 32, dressState: 'clothed' });
    const owns = id % 2 ? 'left' : 'right';
    const family = mode === 'messenger' ? 'messenger-bag' : 'canvas-tote';
    const profile = {
      ...handlingProfile(family),
      hand: owns,
      ...(['loop', 'return'].includes(mode) ? { width: 0.23, height: 0.17, strap: 0.22 } : {}),
    };
    if (band) pal.handlingBag = { profile, stowed: false };
    const rig = buildProceduralAnimeRig(pal, render);
    if (!band) rig.applyPose(BUILTIN_POSES['squat-stand']);
    const skin = rig.root.getObjectByName('torso_skin'),
      worn = rig.root.getObjectByName('worn_shoulder_bag');
    const inspectStrap = band ? createStrapProbe(worn, profile) : undefined;
    const sides = (band ? [owns[0]] : ['l', 'r']).map((side) => region(skin, side, worn));
    let time = 0,
      last = '';
    function tick(dt) {
      rig.update(dt, (time += dt));
      rig.root.updateMatrixWorld(true);
    }
    function emit(pose, step, options = {}) {
      let previous;
      for (const side of sides) {
        const v = side.sample(worn?.visible ? worn : rig.dressing?.movingMesh);
        const strap = inspectStrap?.(worn.visible ? worn : rig.dressing.movingMesh);
        if (strap) {
          if (v.mixed) total.mixedFrames++;
          if (pose === 'place') total.placedMixed += v.mixed;
          total.bandFolds += strap.bandFolds;
          total.bandSlivers += strap.bandSlivers;
          total.longestPct = Math.max(total.longestPct, strap.lengthPct);
          total.shortestPct = Math.min(total.shortestPct, strap.lengthPct);
        }
        console.log(JSON.stringify({ mode, id, last, pose, step, ...options, ...v, ...(strap ? { strap } : {}) }));
        total.samples++;
        for (const key of ['folded', 'cross', 'loop', 'mixed']) total[key] += v[key] ?? 0;
        if (band) total.hardware += v.hardware;
        // Placement lasts 1.8 s. Test the loaded portion through 60% of
        // that leg. Keep recording crossings during unlocking and retreat.
        if (band && pose === 'place' && ((step - steps - 6) * profile.seconds) / steps <= 0.6 * 1.8)
          total.supportedGripMm = Math.max(total.supportedGripMm, v.gripMm);
        if (band && rig.dressing.held) total.held += v.mixed;
        // Measure grip and carry during movement separately from the
        // existing six-frame pause and supported placement checks.
        if (band && (pose === 'lift' || pose === 'return')) {
          const time = pose === 'lift' ? step / steps : (2 * steps + 6 - step) / steps;
          const s = sampleShoulderBag(time);
          if (time < 1 && s.grip === 1) {
            total.loadedMotion++;
            total.loadedMixed += v.mixed;
            total.loadedGripMm = Math.max(total.loadedGripMm, v.gripMm);
            if (s.carry > 0) {
              total.transferMotion++;
              total.transferMixed += v.mixed;
              total.transferGripMm = Math.max(total.transferGripMm, v.gripMm);
            }
          }
        }
        if (previous)
          for (const [i, digit] of previous.entries())
            for (const [j, x] of digit.entries()) total.asymmetryMm = Math.max(total.asymmetryMm, Math.abs(x - v.tip[i][j]));
        previous = v.tip;
      }
    }
    try {
      if (band) {
        for (let i = 0; i < 4; i++) tick(0.05);
        rig.dressing.handle('worn', support, () => {});
        for (let step = 1; step <= 2 * steps + 6; step++) {
          if (step === steps + 7) {
            assert.ok(rig.dressing.held);
            rig.dressing.decide(end);
          }
          tick(profile.seconds / steps);
          emit(step <= steps + 6 ? 'lift' : end, step);
        }
      } else {
        const overrides = mode === 'sweep' ? [-1, -0.5, 0, 0.25, 0.5, 1].flatMap((c) => [-1, 0, 1].map((x) => [c, x])) : [[0, 0]];
        for (const pose of mode === 'sweep' ? sweep : mode === 'static' ? presets : flow) {
          for (const [curl, spread] of overrides) {
            rig.setAnimationState({
              bodyLoop: 'pose-static',
              leftHandPose: pose,
              rightHandPose: pose,
              leftFingerCurl: curl,
              rightFingerCurl: curl,
              leftFingerSpread: spread,
              rightFingerSpread: spread,
            });
            for (let i = 1; i <= 30; i++) {
              tick(1 / 60);
              if (mode === 'flow' || i === 30) emit(pose, i, { curl, spread });
            }
            last = pose;
          }
        }
      }
    } finally {
      for (const side of sides) side.dispose();
      rig.dispose();
    }
  }
  console.error(JSON.stringify({ mode, ...total }));
  assert.equal(total.samples, band && deep ? profiles.length * (2 * steps + 6) : counts[mode] * (grid ? (grid === 'arms' ? 5 : 3) : 1));
  if (verify) {
    for (const key of ['folded', 'cross', 'loop', 'held']) assert.equal(total[key], 0, mode + ' ' + key);
    if (!band) assert.ok(total.asymmetryMm <= 1);
    else {
      if ((coatLooks || grid === 'arms') && mode === 'return') {
        assert.equal(total.loadedMotion, profiles.length * 2 * (steps - Math.ceil(0.25 * steps)));
        assert.ok(total.transferMotion > 0);
        assert.equal(total.loadedMixed, 0, grid + ' fully closed moving grip');
        assert.ok(total.loadedGripMm < 4, grid + ' grip through hand-off');
      }
      assert.equal(total.hardware, 0, mode + ' hand / hardware');
      assert.ok(total.supportedGripMm < 4, mode + ' support grip');
      assert.equal(total.bandFolds, 0, mode + ' strap normals');
      assert.equal(total.bandSlivers, 0, mode + ' strap slivers');
      assert.equal(total.placedMixed, 0, mode + ' placement and release');
      // Retain the original ceiling for threading and returning to the shoulder.
      assert.ok(total.mixed <= 8 * total.samples, mode + ' moving palm / band');
    }
  }
}
