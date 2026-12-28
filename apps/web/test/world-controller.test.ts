import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { WorldController } from '../src/lib/world/world-controller';

function makeTestGame(): Game {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  return Game.create(content, 'city.new-in-town', {
    seed: 1,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
  });
}

describe('instanced-room world controller', () => {
  it('gets as far on a slow computer as on a fast one, and never through a wall', () => {
    const walk = (gap: number, seconds: number) => {
      const ctrl = new WorldController(makeTestGame());
      ctrl.goInside();
      const { minZ, maxZ, minX, maxX } = ctrl.getZone().bounds;
      const from = { ...ctrl.getPlayer() };
      // Across the longer way, wherever there is more room.
      const go = maxX - from.x > from.x - minX ? 1 : -1;
      let feet = 0;
      for (let t = 0; t < seconds; t += gap) {
        ctrl.stepSince(gap, { moveX: go });
        feet += ctrl.getPlayer().distanceDeltaM ?? 0;
      }
      const at = ctrl.getPlayer();
      expect(at.x).toBeGreaterThan(minX);
      expect(at.x).toBeLessThan(maxX);
      expect(at.z).toBeGreaterThan(minZ);
      expect(at.z).toBeLessThan(maxZ);
      return { went: Math.hypot(at.x - from.x, at.z - from.z), feet };
    };
    const fast = walk(0.02, 1.2);
    const slow = walk(0.3, 1.2);
    expect(fast.went).toBeGreaterThan(0.5);
    // The first pictures are taken for hitches.
    expect(slow.went).toBeGreaterThan(fast.went * 0.45);
    expect(slow.feet).toBeCloseTo(slow.went, 1);
    // Straight at the wall for a long time.
    walk(0.4, 12);
  });

  it('does not leap ahead after a single hitch, and jumps once for one press', () => {
    const ctrl = new WorldController(makeTestGame());
    for (let i = 0; i < 10; i++) ctrl.stepSince(1 / 60, {});
    const steps: { dt: number; jump?: boolean }[] = [];
    const step = ctrl.step.bind(ctrl);
    ctrl.step = (dt, given) => {
      steps.push({ dt, jump: given.jump });
      return step(dt, given);
    };
    ctrl.stepSince(3, { moveX: 1 });
    expect(steps).toEqual([{ dt: 0.05, jump: undefined }]);
    for (let i = 0; i < 5; i++) ctrl.stepSince(0.3, {});
    steps.length = 0;
    ctrl.stepSince(0.3, { jump: true });
    expect(steps.length).toBe(6);
    expect(steps.filter((s) => s.jump).length).toBe(1);
  });

  it('projects active Place rooms, bounds collisions, click-to-walk, and doorway room sync', () => {
    const game = makeTestGame();
    const ctrl = new WorldController(game);
    expect(ctrl.isOutside).toBe(true);
    expect(ctrl.goInside()).toBe(true);
    const zone = ctrl.getZone();
    expect(zone.kind).toBe('interior');
    expect(zone.spots.length).toBeGreaterThan(0);

    // Wall clamping prevents walking outside room AABB
    const clamped = zone.clampPosition(999, -999);
    expect(clamped.x).toBeLessThan(zone.bounds.maxX);
    expect(clamped.z).toBeGreaterThan(zone.bounds.minZ);

    // WASD + sprint switches locomotion to 'run' and posture to 'stand'
    ctrl.setPosture('sit');
    const stepRes = ctrl.step(0.05, { moveX: 1, moveZ: 0, sprint: true });
    expect(stepRes.moved).toBe(true);
    expect(ctrl.getPlayer().locomotion).toBe('run');
    expect(ctrl.getPlayer().posture).toBe('stand');

    // Click-to-walk moves toward target
    ctrl.setWalkTarget(0, 0);
    ctrl.step(0.1, {});
    expect(ctrl.getPlayer().locomotion).toBe('walk');

    // Stepping into a doorway portal reports portalTriggered without mutating Game inside step()
    const door = zone.portals.find((p) => p.kind === 'door' && p.targetRoomId);
    if (door && door.targetRoomId) {
      const onPortal = vi.fn();
      let triggered: typeof door | null = null;
      ctrl.setWalkTarget(door.x, door.z);
      for (let i = 0; i < 40; i++) {
        const res = ctrl.step(0.1, { moveX: door.x - ctrl.getPlayer().x, moveZ: door.z - ctrl.getPlayer().z }, onPortal);
        if (res.portalTriggered) {
          triggered = res.portalTriggered;
          break;
        }
      }
      expect(onPortal).toHaveBeenCalled();
      expect(triggered?.targetRoomId).toBe(door.targetRoomId);
      // Caller wraps enterRoomById inside session.mutate()
      ctrl.enterRoomById(door.targetRoomId);
      expect(ctrl.getZone().room.id).toBe(door.targetRoomId);
    }
  });
});
