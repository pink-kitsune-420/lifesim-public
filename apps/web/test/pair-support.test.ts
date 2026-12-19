import { it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES } from '@lifesim/bundled';
import { buildProceduralAnimeRig, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes, type PairInput } from '../src/lib/rig3d/pair-preview';
import { bench, raisedSupport, palmDown } from '../src/lib/rig3d/brace';
import { pairLayouts, sampleSeparation, separationSeconds, createPairDocument, writePair, loadPair } from '../src/lib/studio/pair';

const layout = pairLayouts.find((l) => l.label === 'Supported lean')!.values;
it('keeps a raised support reversible, bounded and compatible with placement files', () => {
  const doc = createPairDocument(),
    second = createPairDocument();
  doc.setMany(layout);
  loadPair(second, writePair(doc));
  expect(second.current).toEqual(doc.current);
  for (const y of [149, 551, Infinity, NaN, -300]) expect(raisedSupport({ ...layout, 'pair.y': y })).toBeNull();
  expect(raisedSupport(layout)).toEqual({ index: 1, lift: 0.3 });
  expect(raisedSupport({ ...layout, 'pair.motionA': 'walk' })).toBeNull();
  doc.undo();
  expect(raisedSupport(doc.current)).toBeNull();
  expect(palmDown('l', new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3())).toBeNull();
  doc.dispose();
  second.dispose();
});

it('separates along either authored direction with no placement or history writes', () => {
  const doc = createPairDocument();
  for (const z of [0, 280, -280, 1100]) {
    doc.setMany({ ...layout, 'pair.z': z });
    const history = doc.history.undo,
      json = writePair(doc);
    let last = Math.abs(z);
    for (let i = 0; i <= 40; i++) {
      const { placement: v } = sampleSeparation(doc.current, (separationSeconds * i) / 40);
      const length = Math.hypot(Number(v['pair.x']), Number(v['pair.z']));
      expect(length).toBeGreaterThanOrEqual(last);
      if (z) expect(Math.sign(Number(v['pair.z']))).toBe(Math.sign(z));
      expect(v['pair.y']).toBe(300);
      last = length;
    }
    expect(last).toBe(Math.max(900, Math.abs(z)));
    expect(doc.history.undo).toBe(history);
    expect(writePair(doc)).toBe(json);
  }
  doc.dispose();
});

it('fits both wrists on a rotated prop and both ankles near the shared floor in either role', () => {
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(pairPalettes({}, 24, 'neutral', 'Match'), (p) => {
    const a = buildProceduralAnimeRig(p);
    actors.push(a);
    return a;
  });
  try {
    // Each actor's standing ankle height: a smaller (e.g. anime) foot rests its ankle lower.
    const restAnkle = actors.map((a) => {
      a.update(1 / 60, 0);
      a.root.updateMatrixWorld(true);
      return a.getJointWorldPositions().lAnkle!.y - a.root.position.y;
    });
    const input: PairInput = { values: layout, paused: true, speed: 1, gesture: 'custom', allowA: false, allowB: false, overlay: false };
    const tick = () => pair.step(input, 1 / 60);
    for (const index of [1, 0]) {
      input.values = {
        ...layout,
        'pair.turnA': 45,
        'pair.turnB': 45,
        'pair.y': index ? 300 : -300,
        'pair.motionA': index ? 'squat-stand' : 'all-fours',
        'pair.motionB': index ? 'all-fours' : 'squat-stand',
      };
      const f = tick();
      expect(f.contact).toBe(false);
      expect(f.braced).toBe(true);
      expect(tick().frame).toBe(f.frame);
      const prop = pair.group.getObjectByName('Pair support')!;
      const a = actors[index]!;
      expect(prop.position.distanceTo(a.root.position)).toBeLessThan(0.0001);
      const joints = a.getJointWorldPositions();
      for (const side of ['l', 'r'] as const) {
        const wrist = a.root.worldToLocal(joints[`${side}Wrist`]!.clone());
        expect(wrist.y).toBeCloseTo(bench.top + bench.palm, 2);
        expect(wrist.z).toBeCloseTo(bench.wrist, 2);
        expect(Math.abs(wrist.x)).toBeCloseTo(0.244, 2);
        // The braced foot keeps about 91% of its standing ankle height above the floor (0.07 m on the default foot).
        expect(joints[`${side}Ankle`]!.y - actors[1 - index]!.root.position.y).toBeCloseTo(restAnkle[index]! * 0.91, 2);
      }
    }
    const prop = pair.group.getObjectByName('Pair support')!;
    // Actor A braces, so actor B steps back while A and the prop stay fixed.
    const marks = { ...input.values, 'pair.z': -290, 'pair.turnA': 0, 'pair.turnB': 0 };
    input.values = marks;
    tick();
    const start = prop.position.clone();
    let lift = 0;
    for (let i = 0; i <= 12; i++) {
      const sample = sampleSeparation(marks, (separationSeconds * i) / 12);
      input.retreat = sample.retreat;
      input.values = sample.placement;
      expect(tick().contact).toBe(false);
      expect(prop.position.distanceTo(start)).toBeLessThan(0.001);
      const j = actors[1]!.getJointWorldPositions();
      lift = Math.max(lift, Math.abs(j.lAnkle!.y - j.rAnkle!.y));
    }
    expect(lift).toBeGreaterThan(0.04);
    input.retreat = null;
    const dispose = vi.spyOn((prop.children[0] as THREE.Mesh).geometry, 'dispose');
    input.brace = false;
    expect(tick().braced).toBe(false);
    expect(prop.parent).toBeNull();
    input.brace = true;
    tick();
    expect(prop.parent).toBe(pair.group);
    input.gesture = 'handshake';
    input.allowA = input.allowB = true;
    expect(tick().braced).toBe(false);
    pair.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  } finally {
    pair.dispose();
  }
});
it('low push-up uses both toe pads as a common floor and respects authored hand targets', () => {
  const actor = buildProceduralAnimeRig(pairPalettes({}, 25, 'neutral', 'Match')[0]);
  try {
    actor.applyPose(BUILTIN_POSES['pushup-low']);
    actor.setAnimationState?.({ bodyLoop: 'pose-static' });
    actor.setPlayback?.({ paused: true });
    actor.update(0, 0);
    const pos = (n: string) => actor.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
    const y = Math.min(pos('lToe').y, pos('rToe').y) - 0.035 + bench.palm;
    for (const side of ['l', 'r'] as const) {
      expect(pos(side + 'Hand').y).toBeCloseTo(y, 2);
      expect(pos(side + 'Forearm').z).toBeLessThan(pos(side + 'Hand').z);
    }
    const goal = pos('lHand');
    goal.y += 0.08;
    actor.setHandIkTarget?.('left', goal, 'open');
    actor.update(0, 0);
    expect(pos('lHand').distanceTo(goal)).toBeLessThan(0.008);
    expect(pos('rHand').y).toBeCloseTo(y, 2);
  } finally {
    actor.dispose();
  }
});

it.each([0, 1])('calibrates the brace for a long trunk, short reach and unequal shoe offsets on actor %i', (index) => {
  const look = { heightPct: '118', torsoLenPct: '116', upperArmLenPct: '85', forearmLenPct: '85', shoulderPct: '126', footPct: '120' };
  const palms = pairPalettes(look, 26, 'neutral', 'Match');
  palms[0] = { ...palms[0], shoeStyle: 'barefoot', shoeLayer: 'removed' };
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(palms, (p) => {
    const a = buildProceduralAnimeRig(p);
    actors.push(a);
    return a;
  });
  try {
    const values = {
      ...layout,
      'pair.turnA': -30,
      'pair.turnB': -30,
      'pair.y': index ? 420 : -420,
      'pair.motionA': index ? 'squat-stand' : 'all-fours',
      'pair.motionB': index ? 'all-fours' : 'squat-stand',
    };
    const input: PairInput = { values, speed: 1, paused: true, gesture: 'custom', allowA: false, allowB: false, overlay: false, supportGuides: true };
    const frame = pair.step(input, 1 / 60);
    const fit = frame.support!.brace!;
    expect(fit.restMm).toBeGreaterThan(950);
    expect(fit.wristMm).toBeLessThan(1);
    const support = pair.group.getObjectByName('Pair support')!;
    const bottom = support.children[5] as THREE.Mesh;
    const floor = bottom.position.y + support.position.y - bottom.scale.y / 2;
    for (const [i, actor] of actors.entries()) {
      const mesh = actor.root.getObjectByName(i ? 'shoes' : 'torso_skin') as THREE.SkinnedMesh;
      let low = Infinity;
      const v = new THREE.Vector3();
      for (let n = 0; n < mesh.geometry.attributes.position.count; n++)
        low = Math.min(low, mesh.getVertexPosition(n, v).applyMatrix4(mesh.matrixWorld).y);
      expect(Math.abs(low - floor - (i === index ? fit.stepMm / 1000 : 0))).toBeLessThan(0.001);
    }
    input.paused = false;
    for (let i = 0; i < 10; i++) {
      const next = pair.step(input, 1 / 60).support!.brace!;
      expect(next.restMm).toBe(fit.restMm);
      expect(next.wristMm).toBeLessThan(0.05);
    }
    input.brace = false;
    expect(pair.step(input, 1 / 60).support?.brace).toBeUndefined();
  } finally {
    pair.dispose();
  }
});
