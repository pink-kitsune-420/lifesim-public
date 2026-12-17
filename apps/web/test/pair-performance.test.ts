import { expect, it } from 'vitest';
import * as THREE from 'three';
import { skinNearest } from '../src/lib/rig3d/skin-nearest';
import { updateDynamicNormals } from '../src/lib/rig3d/dynamic-normals';
import { fitHandTarget, supportPoint } from '../src/lib/rig3d/pose-support';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes, type PairInput } from '../src/lib/rig3d/pair-preview';
import { pairLayouts } from '../src/lib/studio/pair';

it('matches an exhaustive skin search including exact ties, excluded vertices and strict distance bounds', () => {
  const rest = Float32Array.from({ length: 3105 }, (_, i) => Math.sin(i * 71.01) * 0.35);
  const order = Uint32Array.from({ length: 1027 }, (_, i) => 1026 - i);
  const find = skinNearest(rest, order);
  for (let k = 0; k < 500; k++) {
    const p = new THREE.Vector3(Math.sin(k) * 0.41, Math.cos(k * 0.5) * 0.25, Math.sin(k * 0.001));
    const max = (k % 11) * 0.05;
    let best = -1,
      d2 = max * max;
    for (const i of order) {
      const d = p.distanceToSquared(new THREE.Vector3().fromArray(rest, i * 3));
      if (d < d2) {
        d2 = d;
        best = i;
      }
    }
    expect(find(p, max)).toEqual({ i: best, d: Math.sqrt(d2) });
  }
  const p = new THREE.Vector3();
  const ties = new Float32Array(120).fill(4);
  ties.set([1, 0, 0], 0);
  ties.set([-1, 0, 0], 117);
  const nearest = skinNearest(
    ties,
    Uint32Array.from({ length: 40 }, (_, i) => 39 - i),
  );
  expect(nearest(p, 1).i).toBe(-1);
  expect(nearest(p, 2).i).toBe(39);
  expect(skinNearest(ties, new Uint32Array())(p, 2).i).toBe(-1);
});

it('keeps dynamic normals byte-identical to Three for indexed, degenerate and non-indexed triangles', () => {
  for (const geometry of [new THREE.SphereGeometry(0.8, 27, 31), new THREE.BoxGeometry().toNonIndexed(), new THREE.PlaneGeometry(0.8, 0.9, 6, 6)]) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.05 * Math.sin(i));
    for (let i = 0; i < 4; i++) p.setXYZ(i, 0, 0, 0);
    const ref = geometry.clone();
    ref.computeVertexNormals();
    updateDynamicNormals(geometry);
    expect(geometry.getAttribute('normal').array).toEqual(ref.getAttribute('normal').array);
    geometry.deleteAttribute('normal');
    updateDynamicNormals(geometry);
    expect(geometry.getAttribute('normal').array).toEqual(ref.getAttribute('normal').array);
    geometry.dispose();
    ref.dispose();
  }
});

it('handles absent joints, coincident shoulders and separated reach volumes without moving either actor', () => {
  const v = new THREE.Vector3();
  expect(supportPoint({})).toBeNull();
  expect(fitHandTarget({}, {}, v, v)).toBeNull();
  const arm = (x: number) => ({ rShoulder: new THREE.Vector3(x, 1, 0), rElbow: new THREE.Vector3(x, 0.7, 0), rWrist: new THREE.Vector3(x, 0.4, 0) });
  expect(fitHandTarget(arm(0), arm(0), v, v)!.target.y).toBeCloseTo(0.415);
  const result = fitHandTarget(arm(-1), arm(1), v, v)!;
  expect(result.gapMm).toBeCloseTo(830);
  expect(result.target.x).toBeCloseTo(0);
  expect(v.length()).toBe(0);
});

it('levels raised walking supports on pause and fits wrist IK across a height difference', () => {
  const pair = createPairPreview(pairPalettes({ heightPct: '85' }, 24, 'neutral', 'Rowan'), (p) => buildProceduralAnimeRig(p));
  try {
    const values = { ...pairLayouts[2]!.values, 'pair.y': 150 };
    const input: PairInput = {
      values,
      allowA: true,
      allowB: true,
      supportGuides: true,
      plantFeet: true,
      fitReach: true,
      gesture: 'handshake',
      speed: 1,
      paused: false,
      overlay: false,
    };
    const tick = () => pair.step(input, 1 / 60);
    for (let i = 0; i < 60; i++) tick();
    const fit = tick();
    expect(fit.reachMm!).toBeLessThan(3);
    expect(fit.reachGapMm).toBe(0);
    input.values = { ...values, 'pair.x': 1700 };
    expect(tick().reachGapMm!).toBeGreaterThan(100);
    input.paused = true;
    input.allowA = false;
    input.values = { ...values, 'pair.motionB': 'walk', 'pair.y': 350 };
    const elevated = tick();
    expect(elevated.reachGapMm).toBeNull();
    expect(elevated.support!.differenceMm).toBeGreaterThan(180);
    input.values = { ...input.values, 'pair.y': elevated.support!.liftMm };
    expect(Math.abs(tick().support!.differenceMm)).toBeLessThanOrEqual(0.5);
    input.supportGuides = false;
    expect(tick().support).toBeNull();
  } finally {
    pair.dispose();
  }
}, 20000);

it('requires mutual permission for the tentacle greeting and verifies the posed skin against the palm', () => {
  const rigs: ReturnType<typeof buildProceduralAnimeRig>[] = [];
  const pair = createPairPreview(pairPalettes({ speciesModel: 'kraken' }, 24, 'neutral', 'Rowan'), (p) => {
    const rig = buildProceduralAnimeRig(p);
    rigs.push(rig);
    return rig;
  });
  try {
    expect(pair.canGreet).toBe(true);
    const input: PairInput = {
      values: { ...pairLayouts[0]!.values, 'pair.turnA': 35, 'pair.turnB': -35, 'pair.motionA': 'idle' },
      gesture: 'tentacle-greeting',
      allowA: true,
      allowB: false,
      paused: false,
      speed: 1,
      overlay: false,
    };
    const step = () => pair.step(input, 1 / 30);
    expect(step().reachMm).toBeNull();
    input.allowB = true;
    const gap = () => {
      const palm = rigs[1]!.getInteractionSockets!().rHandGrip.position;
      rigs[0]!.root.updateMatrixWorld(true);
      const distances: number[] = [];
      rigs[0]!.root.traverse((o) => {
        if (!(o instanceof THREE.SkinnedMesh) || !o.name.startsWith('species_cecaelia_tentacle_')) return;
        const uv = o.geometry.getAttribute('uv');
        let tip = 0;
        while (tip < uv.count && uv.getY(tip) < 1) tip++;
        expect(tip).toBeLessThan(uv.count);
        const pos = o.getVertexPosition(tip, new THREE.Vector3()).applyMatrix4(o.matrixWorld);
        distances.push(pos.distanceTo(palm));
      });
      expect(distances).toHaveLength(6);
      return Math.min(...distances);
    };
    for (let i = 0; i < 47; i++) step();
    expect(step().reachMm!).toBeLessThan(1);
    expect(gap()).toBeLessThan(0.001);
    input.paused = true;
    step();
    expect(gap()).toBeLessThan(0.001);
    input.allowA = false;
    expect(step().reachMm).toBeNull();
    expect(gap()).toBeGreaterThan(0.1);
  } finally {
    pair.dispose();
  }
});

it('exchanges a spell only between consenting actors, follows their posed hands and stops while paused', () => {
  const rigs: ReturnType<typeof buildProceduralAnimeRig>[] = [];
  const pair = createPairPreview(pairPalettes({ speciesModel: 'elf' }, 24, 'neutral', 'Rowan'), (p) => {
    const rig = buildProceduralAnimeRig(p);
    rigs.push(rig);
    return rig;
  });
  try {
    const input: PairInput = {
      values: { ...pairLayouts[0]!.values },
      gesture: 'spell-exchange',
      allowA: true,
      allowB: false,
      paused: false,
      speed: 1,
      overlay: false,
    };
    const tick = () => {
      pair.step(input, 1 / 30);
      return pair.group.getObjectByName('spell-exchange') as THREE.InstancedMesh | undefined;
    };
    expect(tick()).toBeUndefined();
    input.allowB = true;
    const active = tick()!;
    const phase = active.userData.phase;
    for (let i = 0; i < 8; i++) tick();
    expect(active.userData.phase).toBeGreaterThan(phase);
    for (const i of [0, 1]) {
      const mat = new THREE.Matrix4();
      active.getMatrixAt(i * (active.count - 1), mat);
      const sockets = rigs[i]!.getInteractionSockets!();
      const hand = sockets.rHandGrip.position.clone().add(sockets.rFingerTipIndex.position).multiplyScalar(0.5);
      expect(new THREE.Vector3().setFromMatrixPosition(mat).distanceTo(hand)).toBeLessThan(1e-5);
    }
    input.paused = true;
    const held = active.userData.phase;
    expect(tick()!.userData.phase).toBe(held);
    input.allowA = false;
    expect(tick()).toBeUndefined();
    expect(active.parent).toBeNull();
  } finally {
    pair.dispose();
  }
}, 20000);
