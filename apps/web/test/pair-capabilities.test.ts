import { it, expect, vi } from 'vitest';
import { buildProceduralAnimeRig, type Rig3DInstance } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes, type PairInput } from '../src/lib/rig3d/pair-preview';
import { createPairDocument } from '../src/lib/studio/pair';

function makePair(a: Parameters<typeof pairPalettes>[0], b: Parameters<typeof pairPalettes>[0] = {}) {
  const palettes = pairPalettes(a, 29, 'neutral', 'Rowan');
  Object.assign(palettes[1], b);
  const actors: Rig3DInstance[] = [];
  const pair = createPairPreview(palettes, (p) => {
    const rig = buildProceduralAnimeRig(p);
    actors.push(rig);
    return rig;
  });
  const input: PairInput = {
    values: { ...createPairDocument().current, 'pair.x': 760, 'pair.z': 0, 'pair.turnA': 0, 'pair.turnB': 0 },
    gesture: 'high-five',
    allowA: true,
    allowB: true,
    overlay: true,
    paused: true,
    speed: 1,
    fitReach: true,
  };
  return { actors, pair, input, tick: () => pair.step(input, 1 / 30) };
}

it('does not fit the nearer wrist of a missing hand, and rechecks after a paused turn', () => {
  const { pair, actors, input, tick } = makePair({ leftForearm: 'residual' });
  try {
    const targets = actors.map((a) => vi.spyOn(a, 'setHandIkTarget'));
    const blocked = tick();
    expect(blocked.reachMm).toBeNull();
    expect(blocked.reachGapMm).toBeNull();
    expect(blocked.gestureIssue).toContain('A’s left hand');
    for (const spy of targets) expect(spy.mock.calls.every((call) => call[1] === null)).toBe(true);
    input.values = { ...input.values, 'pair.turnA': 80, 'pair.turnB': -80 };
    expect(tick().gestureIssue).toBe('');
    expect(tick().reachMm).not.toBeNull();
    input.allowA = false;
    expect(tick().reachMm).toBeNull();
    expect(tick().gestureIssue).toBe('');
  } finally {
    pair.dispose();
  }
});

it('requires both available palms for a spell even with mutual permission', () => {
  const { pair, input, tick } = makePair({ rightForearm: 'residual' });
  try {
    input.gesture = 'spell-exchange';
    const blocked = tick();
    expect(pair.group.getObjectByName('spell-exchange')).toBeUndefined();
    expect(blocked.gestureIssue).toContain('A’s right hand');
    expect(blocked.contact).toBe(true);
    input.gesture = 'custom';
    expect(tick().gestureIssue).toBe('');
  } finally {
    pair.dispose();
  }
});

it('requires a palm for the tentacle greeting and never drives absent wrist IK', () => {
  const { pair, actors, input, tick } = makePair({ speciesModel: 'kraken' }, { rightForearm: 'residual' });
  try {
    const aim = vi.spyOn(actors[1]!, 'setHandIkTarget');
    input.gesture = 'tentacle-greeting';
    const blocked = tick();
    expect(blocked.reachMm).toBeNull();
    expect(blocked.gestureIssue).toContain('B’s right hand');
    expect(aim.mock.calls.every((call) => call[1] === null)).toBe(true);
  } finally {
    pair.dispose();
  }
});

it.each(['merfolk', 'lamia-naga', 'arachne-insectoid', 'centaur', 'cecaelia', 'kraken', 'abyssal'] as const)(
  'resolves close placement on %s without restoring inactive human feet',
  (speciesModel) => {
    const { pair, actors, input, tick } = makePair({ speciesModel });
    try {
      input.gesture = 'custom';
      input.values = { ...input.values, 'pair.x': 150 };
      const inspect = tick();
      expect(inspect.reading?.overlaps).toBeGreaterThan(0);
      input.keepApart = true;
      const fit = tick();
      expect(fit.unresolved).toBe(false);
      expect(fit.reading?.gapMm).toBeGreaterThanOrEqual(1.99);
      expect(fit.extraMm).toBeGreaterThan(0);
      expect(actors[0]!.getJointWorldPositions().rAnkle).toBeUndefined();
      expect(actors[0]!.getInteractionSockets!().rFootSole.available).toBe(false);
      expect(tick().extraMm).toBe(fit.extraMm);
      input.allowB = false;
      const off = tick();
      expect(off.extraMm).toBe(0);
      expect(off.reading?.overlaps).toBeGreaterThan(0);
    } finally {
      pair.dispose();
    }
  },
);

it('fits residual limb cores while keeping the endpoint and grip unavailable', () => {
  const { pair, actors, input, tick } = makePair({ leftForearm: 'residual', rightLowerLeg: 'residual' });
  try {
    input.values = { ...input.values, 'pair.x': 150 };
    input.keepApart = true;
    const state = tick();
    expect(state.unresolved).toBe(false);
    expect(state.reading?.gapMm).toBeGreaterThanOrEqual(1.99);
    expect(state.gestureIssue).toContain('left hand');
    expect(state.reachMm).toBeNull();
    const joints = actors[0]!.getJointWorldPositions();
    expect(joints.lWrist).toBeUndefined();
    expect(joints.rAnkle).toBeUndefined();
  } finally {
    pair.dispose();
  }
});

it('does not report group clearance when a sampled actor has an incomplete joint map', () => {
  const { pair, actors, input, tick } = makePair({});
  try {
    input.gesture = 'custom';
    input.paused = false;
    input.actorCount = 3;
    input.extraActors = [{ id: 'C', partner: 'Rowan', motion: 'idle', x: 2000, y: 0, z: 1500, turn: 180, scale: 1, allow: false }];
    expect(tick().reading?.gapMm).toBeGreaterThan(0);
    const c = actors[2]!;
    const original = c.getJointWorldPositions.bind(c);
    const spy = vi.spyOn(c, 'getJointWorldPositions').mockImplementation(() => {
      const map = original();
      delete map.rKnee;
      return map;
    });
    const partial = tick();
    expect(partial.reading).toBeNull();
    expect(partial.incomplete).toBe(true);
    input.values = { ...input.values, 'pair.x': 140 };
    const overlap = tick();
    expect(overlap.incomplete).toBe(true);
    expect(overlap.reading?.gapMm).toBeLessThan(0);
    spy.mockRestore();
    expect(tick().incomplete).toBe(false);
  } finally {
    pair.dispose();
  }
});

it('rejects unavailable or invalid anchors without moving a guest', async () => {
  const { alignMicroToMacroSite } = await import('../src/lib/rig3d/scene-interaction');
  const { pair, actors } = makePair({ leftForearm: 'residual' });
  try {
    const guest = actors[1]!,
      host = actors[0]!;
    const pos = guest.root.position.clone();
    expect(alignMicroToMacroSite(guest, host, 'lHandGrip')).toBeNull();
    expect(alignMicroToMacroSite(guest, host, 'toString')).toBeNull();
    expect(alignMicroToMacroSite(guest, host, 'rHandGrip', { x: NaN })).toBeNull();
    expect(guest.root.position.equals(pos)).toBe(true);
    expect(alignMicroToMacroSite(guest, host, 'rHandGrip')).not.toBeNull();
  } finally {
    pair.dispose();
  }
});

it('clears prior hug goals and applies stage elevation only once in high fives', async () => {
  const { solveCharacterPairInteraction: solve } = await import('../src/lib/rig3d/scene-interaction');
  const { pair, actors } = makePair({});
  try {
    const a = actors[0]!,
      b = actors[1]!;
    const spy = vi.spyOn(a, 'setHandIkTarget');
    solve(a, b, { kind: 'hug' });
    spy.mockClear();
    const low = solve(a, b, { kind: 'high-five' }).handContactWorld!;
    expect(spy).toHaveBeenCalledWith('left', null);
    const high = solve(a, b, { kind: 'high-five', centerWorld: [0, 0.3, 0] }).handContactWorld!;
    expect(high.y - low.y).toBeCloseTo(0.3, 5);
  } finally {
    pair.dispose();
  }
});

it('does not drive a missing forearm in a hug', async () => {
  const { solveCharacterPairInteraction: solve } = await import('../src/lib/rig3d/scene-interaction');
  const { pair, actors } = makePair({ leftForearm: 'residual' });
  try {
    const spy = vi.spyOn(actors[0]!, 'setHandIkTarget');
    solve(actors[0]!, actors[1]!, { kind: 'hug' });
    expect(spy.mock.calls.some(([side, goal]) => side === 'left' && goal !== null)).toBe(false);
    expect(spy.mock.calls.some(([side, goal]) => side === 'right' && goal !== null)).toBe(true);
  } finally {
    pair.dispose();
  }
});

it('probes the outer coil for nearby colliders, then releases on separation', async () => {
  const { createBodyCollisionGroup } = await import('../src/lib/rig3d/scene-interaction');
  const { actorCapsules } = await import('../src/lib/rig3d/body-clearance');
  const { pair, actors, tick } = makePair({ speciesModel: 'lamia-naga' });
  const link = createBodyCollisionGroup('coilTest');
  try {
    tick();
    const host = actors[0]!,
      other = actors[1]!;
    const joints = host.getJointWorldPositions();
    const coil = actorCapsules(host, joints).filter((c) => c.id.startsWith('coil'));
    const end = coil.at(-1)!.end;
    other.root.position.add(end.clone().sub(other.getJointWorldPositions().lAnkle!));
    expect(Math.min(...Object.values(joints).map((j) => j.distanceTo(end)))).toBeGreaterThan(0.55);
    link.update([host, other]);
    const hasLeg = () => host.getSceneColliders!().some((c) => c.id === 'coilTest:1-lKnee-lAnkle');
    expect(hasLeg()).toBe(true);
    other.root.position.x += 5;
    link.update([host, other]);
    expect(hasLeg()).toBe(false);
  } finally {
    link.dispose();
    pair.dispose();
  }
});
