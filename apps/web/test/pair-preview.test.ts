import { sweptObstruction, fitCapsules, measureBodyClearance, type BodyCapsule } from '../src/lib/rig3d/body-clearance';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readCues, writeCues, sampleCues, createPairDocument, pairLayouts, pairMotions, loadPair, writePair } from '../src/lib/studio/pair';
import { registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d/mod-hooks';
import { buildProceduralAnimeRig, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes, type PairInput } from '../src/lib/rig3d/pair-preview';

it('coalesces pair placement and keeps the two sessions and file independent', () => {
  const d = createPairDocument(),
    second = createPairDocument();
  d.begin('drag');
  for (let i = 0; i < 200; i++) d.preview({ 'pair.x': i * 10 - 1000 });
  d.commit();
  expect(d.history.undo).toBe(1);
  expect(second.read('pair.x')).toBe(900);
  d.setMany(pairLayouts[1]!.values);
  const json = writePair(d);
  expect(Object.keys(JSON.parse(json).placement)).toEqual(['pair.motionA', 'pair.motionB', 'pair.turnA', 'pair.turnB', 'pair.x', 'pair.z']);
  loadPair(second, json);
  expect(second.current).toEqual(d.current);
  second.undo();
  expect(second.read('pair.x')).toBe(900);
  d.undo();
  expect(d.read('pair.x')).toBe(990);
  d.begin('drag');
  d.preview({ 'pair.x': 20 });
  d.cancel();
  expect(d.read('pair.x')).toBe(990);
  d.redo();
  expect(writePair(d)).toBe(json);
});
it('rejects extra fields and unsupported poses atomically', () => {
  const d = createPairDocument(),
    sample = JSON.parse(writePair(d));
  for (const patch of [
    { 'pair.x': 1801 },
    { 'pair.x': 101 },
    { 'pair.z': '20' },
    { 'pair.motionA': 'toString' },
    { allowA: true },
    { 'pair.turnB': undefined },
  ]) {
    expect(() => loadPair(d, JSON.stringify({ ...sample, placement: { ...sample.placement, 'pair.turnA': -40, ...patch } }))).toThrow();
  }
  expect(() => loadPair(d, JSON.stringify({ ...sample, allowB: true }))).toThrow();
  expect(d.history.undo).toBe(0);
  expect(d.read('pair.turnA')).toBe(35);
});
it('requires two clothed adults and cleans up even after a partial construction', () => {
  for (const age of [17, NaN, Infinity]) expect(() => pairPalettes({}, age, 'neutral', 'Alex')).toThrow();
  const [a, b] = pairPalettes({ topLayer: 'removed', bottomLayer: 'removed' }, 19, 'neutral', 'Match');
  expect(a.topStyle).toBe('tee');
  expect(b.bottomStyle).toBe('jeans');
  const dispose = vi.fn(),
    create = vi
      .fn()
      .mockReturnValueOnce({ root: new THREE.Group(), dispose })
      .mockImplementation(() => {
        throw Error('Second');
      });
  expect(() => createPairPreview([a, { ...b, age: 14 }], create)).toThrow();
  expect(() => createPairPreview([{ ...a, dressState: 'basewear' }, b], create)).toThrow();
  expect(create).not.toHaveBeenCalled();
  expect(() => createPairPreview([a, b], create)).toThrow('Second');
  expect(dispose).toHaveBeenCalledOnce();
});
it('runs two production rigs on one clock and clears both collider sets and IK on paused withdrawal', () => {
  const d = createPairDocument(),
    actors: Rig3DInstance[] = [];
  const pair = createPairPreview(pairPalettes({}, 24, 'neutral', 'Rowan'), (p) => {
    const r = buildProceduralAnimeRig(p);
    actors.push(r);
    return r;
  });
  const scene = new THREE.Scene();
  scene.add(pair.group);
  const contacts = actors.map((a) => vi.spyOn(a, 'setSceneColliders'));
  const hands = actors.map((a) => vi.spyOn(a, 'setHandIkTarget'));
  const updates = actors.map((a) => vi.spyOn(a, 'update'));
  const disposals = actors.map((a) => vi.spyOn(a, 'dispose'));
  const markers = pair.group.children.slice(2) as THREE.Mesh[];
  const input: PairInput = { values: d.current, paused: false, speed: 2, overlay: true, allowA: true, allowB: false, gesture: 'handshake' };
  function tick() {
    input.values = d.current;
    return pair.step(input, 1 / 60);
  }
  const start = tick();
  expect(start.contact).toBe(false);
  expect(start.reading!.gapMm).toBeGreaterThan(0);
  expect(start.seconds).toBeCloseTo(1 / 30);
  for (const c of contacts) expect(c).not.toHaveBeenCalled();
  for (const marker of markers) expect(marker.visible).toBe(true);
  input.allowB = true;
  input.gesture = 'high-five';
  d.setMany(pairLayouts[2]!.values);
  for (let i = 0; i < 8; i++) tick();
  const five = tick();
  expect(five.reading!.gapMm).toBeGreaterThan(-5);
  const wrists = actors.map((actor) => actor.getJointWorldPositions().rWrist!);
  expect(wrists[0]!.distanceTo(wrists[1]!)).toBeGreaterThan(0.04);
  input.paused = true;
  input.gesture = 'handshake';
  d.set('pair.x', 100);
  const near = tick();
  expect(near.reading!.gapMm).toBeLessThan(0);
  expect(near.seconds).toBe(five.seconds);
  for (const c of contacts) expect(c.mock.calls.at(-1)![1].length).toBeGreaterThan(0);
  for (const h of hands) expect(h).toHaveBeenLastCalledWith('right', expect.any(THREE.Vector3), 'cylinder-grip');
  input.allowA = false;
  input.overlay = false;
  tick();
  for (const c of contacts) expect(c).toHaveBeenLastCalledWith('studio-pair', []);
  for (const h of hands) expect(h).toHaveBeenCalledWith('right', null);
  for (const marker of markers) expect(marker.visible).toBe(false);
  for (const [motion] of pairMotions) {
    d.set('pair.motionB', motion);
    expect(Number.isFinite(tick().reading?.gapMm)).toBe(true);
  }
  expect(updates[0]!.mock.calls).toEqual(updates[1]!.mock.calls);
  expect(actors).toHaveLength(2);
  pair.dispose();
  pair.dispose();
  expect(scene.children).toHaveLength(0);
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
  expect(tick).toThrow();
}, 20000);

it('solves all blocking intervals, including a second obstacle and opposite axis, and rejects incomplete readings', () => {
  function column(x: number): BodyCapsule {
    return { id: String(x), start: new THREE.Vector3(x, 0, 0), end: new THREE.Vector3(x, 1, 0), radiusMm: 50 };
  }
  const a = Array.from({ length: 12 }, (_, i) => column(i === 0 ? 0.16 : 0));
  const b = Array.from({ length: 12 }, () => column(0));
  const axis = new THREE.Vector3(1, 0, 0);
  expect(fitCapsules(a, b, axis)).toBeCloseTo(0.262, 4);
  expect(fitCapsules(a, b, axis.clone().negate())).toBeCloseTo(0.102, 4);
  expect(fitCapsules(a, b, axis, 0.4)).toBe(0.4);
  expect(fitCapsules(a.slice(1), b, axis)).toBeNull();
  expect(fitCapsules(a, b, new THREE.Vector3())).toBeNull();
  expect(fitCapsules(a, b, new THREE.Vector3(NaN, 0, 0))).toBeNull();
  expect(fitCapsules(a, b, axis, NaN)).toBeNull();
  b[1]!.radiusMm = 3000;
  expect(fitCapsules(a, b, axis)).toBeNull();
});
it('keeps the authored midpoint, follows actual posed joints and drops the correction on withdrawal', () => {
  const d = createPairDocument(),
    actors: Rig3DInstance[] = [];
  const pair = createPairPreview(pairPalettes({}, 24, 'neutral', 'Alex'), (p) => {
    const actor = buildProceduralAnimeRig(p);
    actors.push(actor);
    return actor;
  });
  const input: PairInput = {
    values: d.current,
    paused: true,
    speed: 1,
    overlay: true,
    allowA: false,
    allowB: true,
    gesture: 'custom',
    keepApart: true,
  };
  const tick = () => {
    input.values = d.current;
    return pair.step(input, 1 / 60);
  };
  const [a, b] = [actors[0]!, actors[1]!];
  try {
    d.set('pair.x', 0);
    expect(tick().extraMm).toBe(0);
    input.allowA = true;
    const start = tick();
    expect(start.extraMm).toBeGreaterThan(100);
    expect(tick().frame).toBe(start.frame);
    input.overlay = false;
    expect(tick().frame).toBe(start.frame + 1);
    expect(tick().extraMm).toBe(start.extraMm);
    for (const [x, z] of [
      [0, 0],
      [30, 40],
      [-80, 0],
      [0, -100],
    ] as const) {
      d.setMany({ 'pair.x': x, 'pair.z': z, 'pair.motionA': 'dance', 'pair.motionB': 'walk' });
      const saved = writePair(d),
        depth = d.history.undo;
      input.paused = false;
      let previous = 0;
      for (let i = 0; i < 24; i++) {
        const r = tick();
        expect(r.unresolved).toBe(false);
        expect(r.extraMm).toBeGreaterThanOrEqual(previous - 250 / 60 - 0.001);
        previous = r.extraMm;
        const measured = measureBodyClearance(a.getJointWorldPositions(), b.getJointWorldPositions());
        expect(measured!.gapMm).toBeGreaterThanOrEqual(1.999);
        expect(measured!.gapMm).toBeCloseTo(r.reading!.gapMm, 5);
        expect(a.root.position.clone().add(b.root.position).length()).toBeLessThan(1e-6);
        expect(a.root.position.distanceTo(b.root.position) * 1000).toBeCloseTo(Math.hypot(x, z) + r.extraMm, 5);
      }
      expect(d.history.undo).toBe(depth);
      expect(writePair(d)).toBe(saved);
    }
    input.paused = true;
    input.allowB = false;
    const released = tick();
    expect(released.extraMm).toBe(0);
    expect(released.reading!.gapMm).toBeLessThan(0);
    expect(a.root.position.distanceTo(b.root.position)).toBeCloseTo(0.1, 6);
  } finally {
    pair.dispose();
    d.dispose();
  }
}, 20000);

it('keeps legacy placement defaults separate from precise lift and timed cues', () => {
  const doc = createPairDocument(),
    legacy = writePair(doc);
  doc.setMany({ 'pair.turnA': 170, 'pair.y': 15 });
  const raised = writePair(doc);
  expect(JSON.parse(raised).version).toBe(2);
  const first = { durationMs: 1000, placement: doc.current };
  doc.setMany({ 'pair.turnA': -170, 'pair.motionB': 'kneeling', 'pair.y': -15 });
  const second = { durationMs: 250, placement: doc.current };
  const cues = readCues(writeCues([first, second]));
  expect(sampleCues(cues, 500).placement).toMatchObject({ 'pair.turnA': 180, 'pair.motionB': 'idle', 'pair.y': 0 });
  expect(sampleCues(cues, 1000).placement).toEqual(second.placement);
  expect(sampleCues(cues, 1250).done).toBe(true);
  for (const patch of [
    { durationMs: 249 },
    { durationMs: NaN },
    { durationMs: 30001 },
    { action: 'mod' },
    { placement: { ...first.placement, allowA: true } },
    { placement: { ...first.placement, 'pair.y': -1501 } },
  ])
    expect(() => writeCues([first, { ...second, ...patch }])).toThrow();
  expect(() => writeCues(Array(33).fill(first))).toThrow();
  loadPair(doc, legacy);
  expect(doc.read('pair.y')).toBe(0);
  loadPair(doc, raised);
  expect(doc.read('pair.y')).toBe(15);
  expect(pairMotions).toHaveLength(17);
});

it('detects an off-centre crossing between two clear frames and accepts parallel motion', () => {
  const point = (x: number) => [{ id: 'arm', start: new THREE.Vector3(x, 0, 0), end: new THREE.Vector3(x, 1, 0), radiusMm: 12 }];
  expect(sweptObstruction(point(-0.45), point(0.12), point(1), point(-0.33))).toBe(true);
  expect(sweptObstruction(point(-0.45), point(0.12), point(1), point(1.57))).toBe(false);
  expect(sweptObstruction([], point(0), point(0), point(1))).toBe(true);
});

it('requires both actors for extension actions, plants standing feet, and reports wrist reach', () => {
  const close = vi.fn(),
    connect = vi.fn(),
    id = 'test.pair';
  registerRig3DAttachmentHook({
    id,
    mount() {},
    pairActions(a, b) {
      return [
        {
          id: 'space',
          label: 'Space',
          controls: [
            { id: 'amount', label: 'Amount', kind: 'range', min: 0, max: 5, initial: 1 },
            { id: 'amount', label: 'Duplicate', kind: 'trigger' },
            { id: 'invalid', label: 'Bad', kind: 'range', min: 2, max: 0, initial: 1 },
            { id: 'sample', label: 'Sample', kind: 'trigger' },
          ],
          connect(allow) {
            connect();
            expect(allow(a) && allow(b)).toBe(true);
            return {
              step: () => 'Live',
              adjust: (name, v) => name + String(v ?? ''),
              dispose: close,
              correction: () => new THREE.Vector3(0.1, 0, 0),
            };
          },
        },
      ];
    },
  });
  const actors: Rig3DInstance[] = [];
  try {
    const palettes = pairPalettes({}, 25, 'neutral', 'Match');
    expect(() => createPairPreview(palettes, buildProceduralAnimeRig, true)).toThrow();
    const pair = createPairPreview(palettes, (p) => {
      const r = buildProceduralAnimeRig(p);
      actors.push(r);
      return r;
    });
    try {
      const doc = createPairDocument();
      const input: PairInput = {
        values: doc.current,
        paused: false,
        speed: 1,
        plantFeet: true,
        action: id + ':space',
        overlay: false,
        allowA: true,
        allowB: false,
        gesture: 'handshake',
      };
      const tick = () => pair.step(input, 1 / 60);
      tick();
      expect(connect).not.toHaveBeenCalled();
      expect(pair.actions.find((a) => a.id === input.action)?.controls?.length).toBe(2);
      expect(pair.adjust('sample')).toBeNull();
      input.allowB = true;
      expect(tick().status).toBe('Live');
      expect(pair.correction()).toEqual([0.1, 0, 0]);
      expect(pair.adjust('sample')).toBe('sample');
      expect(pair.adjust('amount', 5)).toBe('amount5');
      for (const value of [undefined, NaN, 1.5, 6, -1]) expect(pair.adjust('amount', value)).toBeNull();
      expect(pair.adjust('sample', 1)).toBeNull();
      expect(pair.adjust('missing')).toBeNull();
      const foot = () => actors[0]!.getJointWorldPositions().lAnkle!.clone();
      const start = foot();
      doc.set('pair.x', 940);
      input.values = doc.current;
      for (let i = 0; i < 5; i++) tick();
      expect(start.distanceTo(foot())).toBeLessThan(0.005);
      input.allowB = false;
      input.paused = true;
      expect(pair.correction()).toBeNull();
      expect(pair.adjust('amount', 3)).toBeNull();
      tick();
      expect(close).toHaveBeenCalledOnce();
      input.action = '';
      input.allowB = true;
      expect(tick().reachMm).toBeGreaterThanOrEqual(0);
    } finally {
      pair.dispose();
    }
  } finally {
    unregisterRig3DAttachmentHook(id);
  }
}, 20000);

it('builds 4-actor pair preview cleanly without skin gradient errors', () => {
  const [pA, pB] = pairPalettes({}, 25, 'neutral', 'Match');
  const pair = createPairPreview([pA, pB], buildProceduralAnimeRig);
  try {
    expect(pair.actorCount()).toBe(2);
    const doc = createPairDocument();
    const res = pair.step(
      {
        values: doc.current,
        paused: false,
        speed: 1,
        overlay: false,
        allowA: true,
        allowB: true,
        continuousMotion: true,
        gesture: 'handshake',
        actorCount: 4,
        extraActors: [
          { id: 'C', partner: 'Rowan', allow: true, motion: 'idle', x: -320, y: 0, z: 760, turn: 180, scale: 1 },
          { id: 'D', partner: 'Alex', allow: true, motion: 'idle', x: 320, y: 0, z: 760, turn: 180, scale: 1 },
        ],
      },
      1 / 60,
    );
    expect(pair.actorCount()).toBe(4);
    expect(res.seconds).toBeGreaterThan(0);
  } finally {
    pair.dispose();
  }
}, 25000);

it.each(['phase', 'mutual', 'solid'] as const)('respects ghost touch %s independently of pair permission', (ghostTouch) => {
  const palettes = pairPalettes({ speciesModel: 'ghost', ghostTouch }, 24, 'neutral', 'Rowan');
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(palettes, (p) => {
    const rig = buildProceduralAnimeRig(p);
    actors.push(rig);
    return rig;
  });
  try {
    const root = actors[0]!.root;
    const contacts = vi.spyOn(actors[0]!, 'setSceneColliders');
    const input: PairInput = {
      values: createPairDocument().current,
      paused: false,
      speed: 1,
      overlay: false,
      allowA: true,
      allowB: false,
      gesture: 'handshake',
    };
    expect(root.userData.ghostTouch).toBe(ghostTouch);
    expect(actors[1]!.root.userData.ghostTouch).toBeUndefined();
    expect(pair.step(input, 1 / 60).contact).toBe(false);
    input.allowB = true;
    expect(pair.step(input, 1 / 60).contact).toBe(ghostTouch !== 'phase');
    expect(!!root.userData.materialized).toBe(ghostTouch === 'mutual');
    if (ghostTouch === 'phase') {
      expect(pair.actionsForPair('A', 'B')).toEqual([]);
      expect(contacts).not.toHaveBeenCalled();
    } else expect(contacts.mock.calls.at(-1)![1].length).toBeGreaterThan(0);
    input.paused = true;
    input.allowA = false;
    expect(pair.step(input, 0).contact).toBe(false);
    expect(root.userData.materialized).toBeFalsy();
    if (ghostTouch !== 'phase') expect(contacts).toHaveBeenLastCalledWith('studio-pair', []);
  } finally {
    pair.dispose();
  }
});

it('uses the inside wrists when walking abreast, including reversed placement', () => {
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(pairPalettes({}, 24, 'neutral', 'Rowan'), (p) => {
    const actor = buildProceduralAnimeRig(p);
    actors.push(actor);
    return actor;
  });
  try {
    const layout = pairLayouts.find((l) => l.label === 'Side by side')!;
    for (const direction of [1, -1]) {
      const values = { ...layout.values, 'pair.x': direction * 760 };
      const input: PairInput = {
        values,
        paused: false,
        speed: 1,
        allowA: true,
        allowB: true,
        gesture: direction > 0 ? 'handshake' : 'high-five',
        fitReach: direction < 0,
        overlay: false,
      };
      for (let i = 0; i < 32; i++) pair.step(input, 1 / 60);
      const result = pair.step(input, 1 / 60);
      const a = actors[0]!.getJointWorldPositions(),
        b = actors[1]!.getJointWorldPositions();
      const distance = direction > 0 ? a.lWrist!.distanceTo(b.rWrist!) : a.rWrist!.distanceTo(b.lWrist!);
      // The inside palms meet: the wrists sit one palm depth (as the pair solver measures it) from each other's palm.
      const palm = (actor: Rig3DInstance, side: 'l' | 'r') => 0.26 * actor.root.getObjectByName(side + 'Middle1')!.position.length();
      const palms = direction > 0 ? palm(actors[0]!, 'l') + palm(actors[1]!, 'r') : palm(actors[0]!, 'r') + palm(actors[1]!, 'l');
      expect(palms).toBeGreaterThan(0.04);
      expect(distance).toBeCloseTo(palms, 2);
      for (const [i, actor] of actors.entries()) {
        const left = (i === 0) === direction > 0;
        const joint = (key: string) => actor.root.getObjectByName((left ? 'l' : 'r') + key)!.getWorldPosition(new THREE.Vector3());
        const forward = joint('Middle1').sub(joint('Hand')).normalize();
        const normal = joint('Pinky1')
          .sub(joint('Index1'))
          .cross(forward)
          .normalize()
          .multiplyScalar(left ? 1 : -1);
        expect(normal.x * (left ? 1 : -1)).toBeGreaterThan(0.97);
        expect(forward.y * direction).toBeLessThan(-0.7);
        expect(joint('Thumb2').x * (left ? -1 : 1)).toBeGreaterThan(0);
      }
      expect(result.reachMm).toBeLessThan(6);
    }
  } finally {
    pair.dispose();
  }
});
