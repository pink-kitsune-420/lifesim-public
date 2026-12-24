import { afterEach, describe, expect, it } from 'vitest';
import { worldChoreographySession as session } from '../src/lib/rig3d/choreography';
import {
  readyForWorldActivity,
  resolveWorldStage2DSideActors,
  syncWorldStage3DChoreography,
  type WorldStage2DView,
} from '../src/components/world/world-choreography-bridge';
import type { WorldStageActor } from '../src/components/world/world-stage-state';
import { turnPoint, type QuarterTurn } from '../src/lib/world/view-turn';
import { Group } from 'three';

const actor = (id: string, x: number) =>
  ({ id, x, y: 0, z: 0, yawRad: 0, bodyLoop: 'idle', posture: 'sit', locomotion: 'idle', motion: 'typing' }) as never as WorldStageActor;
const view = (turn: QuarterTurn, kz: number, ground = 0): WorldStage2DView => ({
  stageWidth: 1280,
  stageHeight: 720,
  figureH: 172,
  figureM: 1.72,
  turned: (x, z) => turnPoint(x, z, turn),
  turnRad: (turn * Math.PI) / 2,
  toScreen: (x, y, z) => ({ x: 640 + x * 100, y: 400 + z * 100 * kz - (y - ground) * 100 }),
});
const hug = (y = 0) =>
  session.startGraph(
    'base.hug',
    ['a', 'b'].map((actorId) => ({ actorId, age: 25, allowContact: true, position: [0, y, 0] as [number, number, number], yawRad: 0 })),
    { origin: [0, y, 0], roomId: 'cafe' },
  );
afterEach(() => session.stop());

describe('activities in the drawn views', () => {
  it('puts the two of them face to face wherever the camera stands', () => {
    expect(hug()).toBe(true);
    const cast = [actor('a', 5), actor('b', -5), actor('c', 3)];
    for (const turn of [0, 1, 2, 3] as const) {
      const [a, b, c] = resolveWorldStage2DSideActors(cast, view(turn, 1), 0.016, 'cafe');
      expect(Math.hypot(a!.actor.x - b!.actor.x, a!.actor.z - b!.actor.z)).toBeLessThan(0.8);
      const toB = Math.atan2(b!.actor.x - a!.actor.x, b!.actor.z - a!.actor.z);
      expect(Math.cos(toB - a!.actor.yawRad)).toBeGreaterThan(0.95);
      expect(Math.cos(toB + Math.PI - b!.actor.yawRad)).toBeGreaterThan(0.95);
      expect(c).toEqual({ actor: cast[2], bodyLoop: 'idle', projected: null });
    }
  });

  it('reaches at the same height on the body at any tilt, and on a hill', () => {
    const reach = (kz: number, ground: number) => {
      hug(ground);
      const [a] = resolveWorldStage2DSideActors([actor('a', 0), actor('b', 0)], view(0, kz, ground), 0, 'cafe');
      return a!.projected!.groundY - a!.projected!.rightHandTarget2D!.y;
    };
    expect(reach(0.3, 0)).toBeGreaterThan(80);
    expect(reach(0.3, 0)).toBeLessThan(165);
    expect(Math.abs(reach(1, 0) - reach(0.3, 0))).toBeLessThan(25);
    expect(reach(0.3, 7)).toBeCloseTo(reach(0.3, 0), 3);
  });

  it('leaves everyone alone in another room', () => {
    hug();
    const cast = [actor('a', 5)];
    expect(resolveWorldStage2DSideActors(cast, view(0, 1), 0.016, 'kitchen')[0]).toEqual({ actor: cast[0], bodyLoop: 'idle', projected: null });
    expect(readyForWorldActivity(cast as never, 'kitchen')).toEqual(cast);
  });

  it('gets those who join up from what they were doing, and nobody else', () => {
    hug();
    const [a, c] = readyForWorldActivity([actor('a', 0), actor('c', 1)] as never, 'cafe') as unknown as { posture: string; motion?: string }[];
    expect(a).toMatchObject({ posture: 'stand', motion: undefined });
    expect(c).toMatchObject({ posture: 'sit', motion: 'typing' });
  });

  it('lets go of hands and eyes in 3D when it ends', () => {
    const rig = () => {
      const now: Record<string, unknown> = {};
      return {
        now,
        root: new Group(),
        setHandIkTarget: (side: string, at: unknown) => (now[side] = at),
        setLookAtTarget: (at: unknown) => (now.look = at),
        setAnimationState: () => {},
        update: () => {},
      };
    };
    const [a, b] = [rig(), rig()];
    hug();
    const sync = () => syncWorldStage3DChoreography('a', a as never, new Map([['b', { rig: b as never }]]), 0.016, 'cafe');
    expect(sync()).toBe(true);
    expect(Object.values(a.now).some(Boolean)).toBe(true);
    session.stop();
    expect(sync()).toBe(false);
    for (const r of [a, b]) expect(Object.values(r.now).filter(Boolean)).toEqual([]);
  });
});
