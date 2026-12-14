import * as T from 'three';
import { describe, it, expect } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { roomStride, stepCount } from '../src/lib/garment-stride';
import { planCarryPath, carryRoute } from '../src/lib/garment-route';
import { garmentSpace } from '../src/lib/garment-space';
import { garmentTargets } from '../src/lib/garment-room';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { placementMotion, roomMotion } from '../src/lib/rig3d/garment-placement';
import { carryClearance } from '../src/lib/rig3d/garment-clearance';
import type { Rig3DInstance } from '../src/lib/rig3d/rig3d-types';
import { render } from './port-test-utils';

function room() {
  const space = garmentSpace('Lobby', 'hall', 1, garmentTargets([{ id: 'oak', label: 'Desk', height: 0.78, occupied: true }], []))!;
  Object.assign(space.anchors[0]!, { x: -1.8, z: 0, yaw: -Math.PI / 2 });
  Object.assign(space.anchors[1]!, { x: 1.25, z: 0.55, yaw: 0 });
  space.furniture = [{ type: 'plant', x: 0, z: 0, w: 0.6, d: 0.6 }];
  return space;
}
describe('Planted feet', () => {
  it.each([
    [0, Math.PI],
    [0, -Math.PI],
    [1.18, 0],
    [0.03, 0],
  ])('retains one fixed support through a leg of %s metres and %s radians', (distance, angle) => {
    const steps = stepCount(distance, angle);
    for (let i = 0; i < steps; i++) {
      for (const u of [0, 0.1, 0.35, 0.5, 0.83, 1]) {
        const sample = roomStride(distance, angle, (i + u) / steps);
        const planted = i % 2 === (angle < 0 ? 1 : 0) ? sample.right : sample.left;
        expect(planted.lift).toBe(0);
        expect(sample.progress * distance + planted.forward).toBeCloseTo((i * distance) / (steps - 1), 9);
        expect(sample.progress * angle + planted.yaw).toBeCloseTo((i * angle) / (steps - 1), 9);
      }
    }
    expect(roomStride(distance, angle, 1).progress).toBe(1);
  });
  it('adapts stride length and handles a doorway approach as a stance without a garment id', () => {
    const lobby = room();
    const a = { x: 0, z: 1.9, yaw: 0 },
      b = { x: 0, z: 2.1, yaw: -Math.PI };
    expect(stepCount(3, 0, 0.32)).toBeGreaterThan(stepCount(3, 0, 0.44));
    const plan = planCarryPath(lobby, a, b)!;
    expect(plan.sample(Infinity)).toMatchObject({ ...b, done: true });
    expect(planCarryPath(lobby, a, { ...b, x: Infinity })).toBeUndefined();
    expect(planCarryPath(lobby, a, { ...b, z: 3 })).toBeUndefined();
    expect(planCarryPath(lobby, a, b, 0)).toBeUndefined();
  });
  it.each([
    ['87', '90', 'blazer'],
    ['100', '100', 'jacket'],
    ['114', '114', 'blazer'],
  ])(
    'plants through a detour at height %s and width %s with %s',
    (heightPct, shoulderPct, topStyle) => {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle, topLayer: 'removed', heightPct, shoulderPct }), render);
      try {
        const space = room();
        const handling = roomMotion(rig, { space, id: 'oak', serial: 1, skipWalk: false }, placementMotion(rig, 'surface', 0.78, 0));
        for (let i = 0; i < 21; i++) handling.step(0.1);
        expect(handling.travel('')).toBe(true);
        const route = carryRoute(space, 'oak', '', rig.dressing!.stepLength)!;
        expect(route.points.length).toBeGreaterThan(2);
        let previous: T.Vector3[] | undefined,
          peak = 0,
          swings = 0,
          arrived = false;
        for (let frame = 0; frame <= Math.ceil(route.duration * 30) + 2; frame++) {
          const state = handling.step(frame ? 1 / 30 : 0);
          expect('blocked' in state).toBe(false);
          const joints = rig.getJointWorldPositions();
          const pair = [joints.lAnkle!, joints.rAnkle!];
          if (previous) {
            const offset = pair.map((p, k) => Math.hypot(p.x - previous![k]!.x, p.z - previous![k]!.z));
            peak = Math.max(peak, Math.min(...offset));
            if (Math.abs(pair[0]!.y - pair[1]!.y) > 0.035) swings++;
          }
          previous = pair;
          if (state.held) {
            arrived = true;
            break;
          }
        }
        expect(peak).toBeLessThan(0.001);
        expect(swings).toBeGreaterThan(10);
        expect(arrived).toBe(true);
      } finally {
        rig.dispose();
      }
    },
    20000,
  );
});
describe('Held clearance', () => {
  it('prefers broad clearance but retains a guarded route through a narrow doorway', () => {
    const space = room();
    space.anchors = [];
    space.furniture = [];
    const from = { x: 0, z: -1, yaw: 0 },
      to = { x: 0, z: 1, yaw: 0 };
    expect(planCarryPath(space, from, to)?.radius).toBe(0.48);
    space.furniture = [-1, 1].map((sign) => ({ type: 'cabinet', x: sign * 1.94, z: 0, w: 3, d: 0.25 }));
    expect(planCarryPath(space, from, to)?.radius).toBe(0.41);
    for (const wall of space.furniture) wall.w = 3.1;
    expect(planCarryPath(space, from, to)).toBeUndefined();
  });

  it.each(['wrist', 'cloth'])('rejects a %s crossing a thin obstacle between samples', (part) => {
    const hall = room();
    hall.anchors = [];
    hall.furniture = [{ type: 'cabinet', x: 0, z: 0, w: 0.05, d: 0.5 }];
    let reason = '';
    const clear = carryClearance(hall, new T.Matrix4(), undefined, (text) => {
      reason = text;
    });
    const root = new T.Group();
    const coat = new T.Mesh(new T.BoxGeometry(0.12, 0.1, 0.1), new T.MeshBasicMaterial());
    coat.name = 'jacket_in_motion';
    root.add(coat);
    const wrist = new T.Vector3(-0.3, 0.84, 0);
    coat.position.copy(wrist);
    const fake = {
      root,
      getJointWorldPositions: () => {
        root.updateMatrixWorld(true);
        return { lWrist: wrist, rWrist: wrist };
      },
    } as unknown as Rig3DInstance;
    expect(clear(fake)).toBe(true);
    if (part === 'cloth') coat.position.x = 0.3;
    else wrist.x = 0.3;
    expect(clear(fake)).toBe(false);
    expect(reason).toBe((part === 'cloth' ? 'Garment' : 'Left hand') + ' cannot clear the cabinet.');
    expect(carryClearance(hall, new T.Matrix4())(fake)).toBe(true);
    coat.geometry.dispose();
    coat.material.dispose();
  });
});
