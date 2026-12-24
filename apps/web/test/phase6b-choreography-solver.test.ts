import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  ChoreographyRegistry,
  expandActivityGraphRoles,
  FURNITURE_ANCHORS,
  indexForSlotId,
  LodHysteresisController,
  resolveFurnitureSocketWorld,
  slotIdForIndex,
  solveChoreographyTick,
  validateActivityGraph,
  assignChoreographyLod,
  type ActivityGraph,
  type ChoreographyActorInput,
} from '../src/lib/rig3d';
import { createPairPreview } from '../src/lib/rig3d/pair-preview';
import { createDefaultExtraActor, createPairDocument, groupLayouts, indexForSlot, slotForIndex } from '../src/lib/studio/pair';

function makeActor(idx: number, overrides: Partial<ChoreographyActorInput> = {}): ChoreographyActorInput {
  return {
    slotId: slotIdForIndex(idx),
    position: [idx * 0.6, 0, 0],
    yawRad: 0,
    scale: 1,
    bodyPlan: 'plantigrade',
    stance: 'stand',
    canEscalatePosture: true,
    allowContact: true,
    age: 26,
    ...overrides,
  };
}

describe('Phase 6B — Dynamic N-Actor Slots, Furniture Anchors & Registry Gating', () => {
  it('maps dynamic slot IDs cleanly beyond A-D without any 4-actor cap', () => {
    expect(slotIdForIndex(0)).toBe('A');
    expect(slotIdForIndex(3)).toBe('D');
    expect(slotIdForIndex(5)).toBe('F');
    expect(slotIdForIndex(25)).toBe('Z');
    expect(slotIdForIndex(26)).toBe('actor-27');
    expect(indexForSlotId('A')).toBe(0);
    expect(indexForSlotId('F')).toBe(5);
    expect(indexForSlotId('actor-27')).toBe(26);
    expect(slotForIndex(9)).toBe('J');
    expect(indexForSlot('J')).toBe(9);
    const e = createDefaultExtraActor(4);
    const f = createDefaultExtraActor(5);
    expect(e.id).toBe('E');
    expect(f.id).toBe('F');
    expect(e.allow).toBe(false);
    expect(groupLayouts.some((g) => g.actorCount >= 6)).toBe(true);
  });

  it('resolves all parametric furniture anchors cleanly in world space', () => {
    for (const [kind, spec] of Object.entries(FURNITURE_ANCHORS)) {
      expect(spec.anchors.length).toBeGreaterThan(0);
      for (const anchor of spec.anchors) {
        const world = resolveFurnitureSocketWorld(
          { kind: kind as keyof typeof FURNITURE_ANCHORS, position: [1, 0, -0.5], yawRad: Math.PI / 2 },
          anchor.id,
        );
        expect(world).not.toBeNull();
        expect(Number.isFinite(world!.position.x)).toBe(true);
        expect(Number.isFinite(world!.position.y)).toBe(true);
        expect(Number.isFinite(world!.position.z)).toBe(true);
        expect(world!.normal.length()).toBeCloseTo(1, 5);
      }
    }
  });

  it('validates ActivityGraph schemas, expands unlimited roles, and blocks adult graphs for minors/disabled edition', () => {
    const registry = new ChoreographyRegistry();
    const platonic: ActivityGraph = {
      id: 'base.circle-dance',
      version: 1,
      label: 'Circle Dance',
      category: 'group',
      adultOnly: false,
      minActors: 2,
      maxActors: null,
      roles: [
        { roleId: 'lead', label: 'Lead', preferredStances: ['stand'], canEscalatePosture: true, allowContact: true },
        { roleId: 'dancer', label: 'Dancer', preferredStances: ['stand'], canEscalatePosture: true, allowContact: true },
      ],
      expansionRoleTemplate: { roleId: 'member', label: 'Member', preferredStances: ['stand'], canEscalatePosture: true, allowContact: true },
      constraints: [],
      handGrips: [],
      gaze: [],
    };
    const adult: ActivityGraph = {
      id: 'mod.test-adult-graph',
      version: 1,
      label: 'Test Adult Graph',
      category: 'intimate-18+',
      adultOnly: true,
      minActors: 2,
      maxActors: null,
      roles: [
        { roleId: 'a', label: 'A', preferredStances: ['stand'], canEscalatePosture: true, allowContact: true, adultOnly: true },
        { roleId: 'b', label: 'B', preferredStances: ['stand'], canEscalatePosture: true, allowContact: true, adultOnly: true },
      ],
      constraints: [
        {
          id: 'c1',
          kind: 'contact',
          fromRole: 'a',
          fromSocket: 'mod:primary',
          toRole: 'b',
          toSocket: 'mod:secondary',
          priority: 100,
          adultOnly: true,
        },
      ],
      handGrips: [],
      gaze: [],
    };

    expect(validateActivityGraph(platonic)).toBeNull();
    expect(validateActivityGraph(adult)).toBeNull();
    registry.register(platonic, 'base');
    registry.register(adult, 'test-addon');

    expect(expandActivityGraphRoles(platonic, 10)).toHaveLength(10);
    // Base platonic always visible; adult blocked without active addon + age >= 18.
    expect(registry.list({ actorAge: 16, includeAdult: true }).map((g) => g.id)).toEqual(['base.circle-dance']);
    expect(registry.list({ actorAge: 25, includeAdult: false }).map((g) => g.id)).toEqual(['base.circle-dance']);
    expect(registry.get('mod.test-adult-graph', { actorAge: 17, includeAdult: true })).toBeNull();
    expect(registry.get('mod.test-adult-graph', { actorAge: 24, includeAdult: false })).toBeNull();
  });
});

describe('Phase 6B — Hierarchical 4-Tier Multi-Actor IK Solver & Tiered LOD', () => {
  it('solves dynamic N=2, 3, 4, 6, 10 actor scenes cleanly with pairwise separation and finite coordinates', () => {
    for (const n of [2, 3, 4, 6, 10]) {
      const actors = Array.from({ length: n }, (_, i) =>
        makeActor(i, {
          // Intentionally place all actors overlapping at origin to verify separation.
          position: [i * 0.05, 0, 0],
          isCameraFocus: i < 2,
        }),
      );
      const constraints = actors.slice(1).map((a, i) => ({
        id: `c-${i}`,
        kind: 'proximity' as const,
        fromRole: a.slotId,
        fromSocket: 'chest_front' as const,
        toRole: actors[0]!.slotId,
        toSocket: 'chest_front' as const,
        priority: 80 - i,
        targetGapMm: 520,
      }));
      const res = solveChoreographyTick({ actors, constraints });
      expect(res.actors).toHaveLength(n);
      expect(res.activeConstraintCount).toBe(n - 1);
      expect(res.droppedConstraintCount).toBe(0);
      for (const a of res.actors) {
        expect(a.position.every(Number.isFinite)).toBe(true);
        expect(Number.isFinite(a.yawRad)).toBe(true);
      }
      if (n >= 4) {
        expect(res.separationPassMoved).toBe(true);
      }
    }
  });

  it('escalates posture automatically on giant x pixie size mismatch and mixed species', () => {
    // Giant (2.2x) bending/kneeling down to meet standard/pixie target (0.45x)
    const giant = makeActor(0, { scale: 2.2, position: [0, 0, 0], stance: 'stand' });
    const pixie = makeActor(1, { scale: 0.45, position: [0.9, 0, 0], stance: 'stand' });
    const gpRes = solveChoreographyTick({
      actors: [giant, pixie],
      constraints: [
        {
          id: 'gp-lower',
          kind: 'contact',
          fromRole: 'A',
          fromSocket: 'chest_front',
          toRole: 'B',
          toSocket: 'chest_front',
          priority: 100,
          targetGapMm: 220,
          maxTensionMm: 80,
        },
        {
          id: 'gp-lift',
          kind: 'contact',
          fromRole: 'B',
          fromSocket: 'chest_front',
          toRole: 'A',
          toSocket: 'chest_front',
          priority: 90,
          targetGapMm: 220,
          maxTensionMm: 80,
        },
      ],
    });
    expect(gpRes.actorMap.A!.escalated).toBe(true);
    expect(['crouch', 'kneel', 'sit']).toContain(gpRes.actorMap.A!.stance);
    expect(gpRes.actorMap.B!.escalated).toBe(true);
    expect(['carry', 'stand']).toContain(gpRes.actorMap.B!.stance);

    // Mixed species escalation ladders
    const cases = [
      ['serpentine-lamia', 'coil-elevate'],
      ['quadruped-centaur', 'crouch'],
      ['arachnid', 'crouch'],
      ['merfolk-tail', 'coil-elevate'],
    ] as const;
    for (const [plan, expected] of cases) {
      const a = makeActor(0, { bodyPlan: plan, scale: 1.5, position: [0, 0, 0] });
      const b = makeActor(1, { bodyPlan: 'plantigrade', scale: 0.7, position: [0.9, 0, 0] });
      const res = solveChoreographyTick({
        actors: [a, b],
        constraints: [
          {
            id: 'm',
            kind: 'contact',
            fromRole: 'A',
            fromSocket: 'chest_front',
            toRole: 'B',
            toSocket: 'chest_front',
            priority: 100,
            targetGapMm: 250,
            maxTensionMm: 80,
          },
        ],
      });
      expect(res.actorMap.A!.escalated, plan).toBe(true);
      expect(res.actorMap.A!.stance, plan).toBeDefined();
      if (plan === 'serpentine-lamia') expect(res.actorMap.A!.stance).toBe(expected);
    }
  });

  it('anchors roles to furniture sockets and pushes non-seated actors clear of furniture bounds', () => {
    const seated = makeActor(0, { position: [0, 0, 0] });
    const standing = makeActor(1, { position: [0, 0, 0.2], stance: 'stand' });
    const res = solveChoreographyTick({
      actors: [seated, standing],
      furniture: { kind: 'couch', position: [0, 0, 0], yawRad: 0 },
      constraints: [
        {
          id: 'sit-couch',
          kind: 'support',
          fromRole: 'A',
          fromSocket: 'pelvis_rear',
          toRole: 'scene',
          toSocket: 'furniture:couch_seat',
          priority: 100,
        },
      ],
    });
    expect(res.actorMap.A!.stance).toBe('sit');
    expect(res.furnitureAdjustedCount).toBeGreaterThanOrEqual(1);
    // Standing actor pushed outside couch bounds (|z| >= maxZ 0.45 + radius 0.24 = 0.69)
    expect(Math.abs(res.actorMap.B!.position[2])).toBeGreaterThanOrEqual(0.68);
  });

  it('drops incident constraints, grips, and contacts immediately on consent withdrawal or minor age', () => {
    const a = makeActor(0, { allowContact: true, age: 25 });
    const b = makeActor(1, { allowContact: false, age: 25 });
    const c = makeActor(2, { allowContact: true, age: 17 });
    const res = solveChoreographyTick({
      actors: [a, b, c],
      constraints: [
        { id: 'ab', kind: 'contact', fromRole: 'A', fromSocket: 'chest_front', toRole: 'B', toSocket: 'chest_front', priority: 100 },
        {
          id: 'ac-adult',
          kind: 'contact',
          fromRole: 'A',
          fromSocket: 'pelvis_front',
          toRole: 'C',
          toSocket: 'pelvis_front',
          priority: 90,
          adultOnly: true,
        },
      ],
      handGrips: [{ roleId: 'A', side: 'right', targetRole: 'B', targetSocket: 'shoulder_l', pose: 'palm-rest' }],
    });
    expect(res.activeConstraintCount).toBe(0);
    expect(res.droppedConstraintCount).toBe(2);
    expect(res.actorMap.A!.rightHandTarget).toBeNull();
    expect(res.actorMap.B!.contactSolverActive).toBe(false);
  });

  it('assigns tiered LOD budgets cleanly across 14 actors and applies EMA hysteresis without oscillation', () => {
    const actors = Array.from({ length: 14 }, (_, i) => makeActor(i, { isCameraFocus: i < 2, distanceToCamera: i * 0.8 }));
    const lods = assignChoreographyLod(actors, new Map());
    expect(lods.filter((l) => l.tier === 'high')).toHaveLength(3);
    expect(lods.filter((l) => l.tier === 'medium')).toHaveLength(3);
    expect(lods.filter((l) => l.tier === 'low')).toHaveLength(6);
    expect(lods.filter((l) => l.tier === 'crowd-proxy')).toHaveLength(2);

    const ctrl = new LodHysteresisController({ maxHigh: 3, maxMedium: 6, maxLow: 12, stepDownMs: 22, stepUpMs: 14, hysteresisFrames: 5 });
    for (let i = 0; i < 4; i++) ctrl.update(40);
    expect(ctrl.currentStepDown).toBe(0); // Still inside hysteresis window.
    for (let i = 0; i < 10; i++) ctrl.update(40);
    expect(ctrl.currentStepDown).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 20; i++) ctrl.update(8);
    expect(ctrl.currentStepDown).toBe(0);
  });

  it('runs createPairPreview live with N=6 actors and reports tiered LOD assignments', () => {
    const render = resolveArtStyle('soft-anime-cel').render;
    const mkPal = (id: string) =>
      rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'shorts', shoeStyle: 'sneakers' }, { actorId: id, age: 25, dressState: 'clothed' });
    const preview = createPairPreview([mkPal('pA'), mkPal('pB')], (p) => buildProceduralAnimeRig(p, render));
    const doc = createPairDocument();
    try {
      const extras = [2, 3, 4, 5].map((i) => createDefaultExtraActor(i));
      const res = preview.step(
        {
          values: doc.current,
          paused: true,
          speed: 1,
          overlay: false,
          allowA: false,
          allowB: false,
          gesture: 'custom',
          actorCount: 6,
          extraActors: extras,
          furniture: 'couch',
        },
        1 / 60,
      );
      expect(preview.actorCount()).toBe(6);
      expect(res.lodAssignments).toHaveLength(6);
      expect(res.choreography).not.toBeNull();
      expect(res.choreography!.actors).toHaveLength(6);
    } finally {
      preview.dispose();
      doc.dispose();
    }
  });
});
