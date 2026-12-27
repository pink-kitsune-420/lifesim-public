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
