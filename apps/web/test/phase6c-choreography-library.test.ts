import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { registerEditionAddon, setEditionAddonEnabled, unregisterEditionAddon } from '@lifesim/bundled';
import {
  buildPairLayoutForGraph,
  ChoreographyDirectorBridge,
  ChoreographyRegistry,
  createStageFurnitureProp,
  defaultChoreographyRegistry,
  FURNITURE_ANCHORS,
  PLATONIC_ACTIVITY_GRAPHS,
  registerPlatonicActivityGraphs,
  resolveGraphForSlots,
  slotIdForIndex,
  solveChoreographyTick,
  validateActivityGraph,
  type ActivityGraph,
  type FurnitureKind,
} from '../src/lib/rig3d/choreography';

describe('Phase 6C — Platonic pack, furniture props, director bridge & subscriptions', () => {
  it('auto-registers all 10 valid non-adult Base platonic ActivityGraphs', () => {
    expect(PLATONIC_ACTIVITY_GRAPHS.length).toBeGreaterThanOrEqual(10);
    for (const graph of PLATONIC_ACTIVITY_GRAPHS) {
      expect(validateActivityGraph(graph)).toBeNull();
      expect(graph.adultOnly).toBe(false);
      expect(graph.category).not.toBe('intimate-18+');
      expect(graph.roles.every((r) => r.allowContact === false)).toBe(true);
      expect(defaultChoreographyRegistry.get(graph.id)).toBeTruthy();
    }
  });

  it('expands unlimited group graphs to 6 and 10 actors and remaps semantic roles to slots', () => {
    for (const id of ['base.crowd-mingle', 'base.sitting-circle', 'base.tabletop-gathering']) {
      const graph = defaultChoreographyRegistry.get(id)!;
      expect(graph.maxActors).toBeNull();
      for (const n of [6, 10]) {
        const slots = Array.from({ length: n }, (_, i) => slotIdForIndex(i));
        const resolved = resolveGraphForSlots(graph, slots);
        expect(resolved.roles).toHaveLength(n);
        for (const g of resolved.gaze) {
          if (g.targetRole !== 'camera' && g.targetRole !== 'forward') {
            expect(slots).toContain(g.roleId);
            expect(slots).toContain(g.targetRole);
          }
        }
        const layout = buildPairLayoutForGraph(graph, n);
        expect(layout.actorCount).toBe(n);
        expect(layout.extras).toHaveLength(n - 2);
        expect(layout.extras.every((e) => e.allow === false)).toBe(true);
      }
    }
  });

  it('builds visible Three.js furniture props matching FURNITURE_ANCHORS bounds and disposes cleanly', () => {
    const kinds: Exclude<FurnitureKind, 'none'>[] = ['bed', 'couch', 'chair', 'bench', 'table', 'wall'];
    for (const kind of kinds) {
      const prop = createStageFurnitureProp(kind);
      expect(prop.kind).toBe(kind);
      expect(prop.group.children.length).toBeGreaterThanOrEqual(2);
      prop.place({ kind, position: [1, 0, -0.5], yawRad: Math.PI / 4 });
      expect(prop.group.position.x).toBeCloseTo(1, 5);
      expect(prop.group.position.z).toBeCloseTo(-0.5, 5);

      const box = new THREE.Box3().setFromObject(prop.group);
      const spec = FURNITURE_ANCHORS[kind].bounds;
      // Local bounds height (before pillows/backrest extras) covers the anchor surface Y.
      expect(box.max.y).toBeGreaterThanOrEqual(spec.maxY - 0.01);
      expect(box.min.y).toBeGreaterThanOrEqual(-0.02);

      prop.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          expect(obj.raycast).toBeTypeOf('function');
        }
      });

      const parent = new THREE.Group();
      parent.add(prop.group);
      prop.dispose();
      expect(prop.group.parent).toBeNull();
    }
  });

  it('supports registry subscribe/notify on register, unregister, unregisterOwner, and clear', () => {
    const reg = new ChoreographyRegistry();
    const calls = vi.fn();
    const unsub = reg.subscribe(calls);
    registerPlatonicActivityGraphs(reg);
    expect(calls).toHaveBeenCalledTimes(PLATONIC_ACTIVITY_GRAPHS.length);
    reg.unregister('base.handshake');
    expect(calls).toHaveBeenCalledTimes(PLATONIC_ACTIVITY_GRAPHS.length + 1);
    reg.unregisterOwner('base');
    expect(calls).toHaveBeenCalledTimes(PLATONIC_ACTIVITY_GRAPHS.length + 2);
    unsub();
    reg.register(PLATONIC_ACTIVITY_GRAPHS[0]!, 'base');
    expect(calls).toHaveBeenCalledTimes(PLATONIC_ACTIVITY_GRAPHS.length + 2);
  });

  it('runs director bridge instantiate, JSON round-trip, validation, and adult gating', () => {
    const reg = new ChoreographyRegistry();
    registerPlatonicActivityGraphs(reg);
    const bridge = new ChoreographyDirectorBridge(reg);

    const handshake = bridge.instantiate('base.handshake', { actorCount: 2 });
    expect(handshake).not.toBeNull();
    const json = bridge.exportGraphJson(handshake!.graph);
    const parsed = bridge.parseGraphJson(json);
    expect(parsed.error).toBeNull();
    expect(parsed.graph?.id).toBe('base.handshake');

    const bad = bridge.parseGraphJson('{not-json');
    expect(bad.graph).toBeNull();
    expect(bad.error).toBeTruthy();

    const invalid = bridge.parseGraphJson(JSON.stringify({ id: 'x', version: 99 }));
    expect(invalid.graph).toBeNull();
    expect(invalid.error).toMatch(/version/i);

    // Adult-gated graph checks
    const adultGraph: ActivityGraph = {
      id: 'test.adult-pair',
      version: 1,
      label: 'Adult Pair',
      category: 'intimate-18+',
      adultOnly: true,
      minActors: 2,
      maxActors: 2,
      roles: [
        { roleId: 'a', label: 'A', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false, adultOnly: true },
        { roleId: 'b', label: 'B', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false, adultOnly: true },
      ],
      constraints: [],
      handGrips: [],
      gaze: [],
    };
    reg.register(adultGraph, 'test-addon');

    expect(bridge.instantiate('test.adult-pair', { actorAge: 17, includeAdult: true })).toBeNull();
    expect(bridge.instantiate('test.adult-pair', { actorAge: 25, includeAdult: false })).toBeNull();

    const addonId = 'test.phase6c.addon';
    registerEditionAddon({
      id: addonId,
      label: 'Test Adult Addon',
      description: 'Test edition addon',
      ageGate: 18,
    });
    setEditionAddonEnabled(addonId, true);
    try {
      expect(bridge.instantiate('test.adult-pair', { actorAge: 25, includeAdult: true })).not.toBeNull();
      setEditionAddonEnabled(addonId, false);
      expect(bridge.instantiate('test.adult-pair', { actorAge: 25, includeAdult: true })).toBeNull();
    } finally {
      unregisterEditionAddon(addonId);
    }
  });

  it('solves resolved semantic roles on live tick for base.hug and base.couch-cuddle', () => {
    const hug = defaultChoreographyRegistry.get('base.hug')!;
    const resolved = resolveGraphForSlots(hug, ['A', 'B']);
    const result = solveChoreographyTick({
      actors: [
        { slotId: 'A', position: [-0.4, 0, 0], yawRad: Math.PI / 2, allowContact: true, age: 24 },
        { slotId: 'B', position: [0.4, 0, 0], yawRad: -Math.PI / 2, allowContact: true, age: 24 },
      ],
      constraints: resolved.constraints,
      handGrips: resolved.handGrips,
      gaze: resolved.gaze,
      rhythm: resolved.rhythm,
      timeSeconds: 0.5,
    });
    expect(result.activeConstraintCount).toBe(1);
    expect(result.actorMap.A?.leftHandTarget).not.toBeNull();
    expect(result.actorMap.B?.rightHandTarget).not.toBeNull();
    expect(result.actorMap.A?.gazeTarget).not.toBeNull();
  });
});
