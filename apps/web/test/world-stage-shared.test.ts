import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { formatActorLabel2D } from '../src/components/world/world-stage-2d-hud';
import {
  applyActorWearState,
  buildStagedLocationPayload,
  computeJoystickVector,
  computeJoystickVectorFromOrigin,
} from '../src/components/world/world-stage-shared';

function makeGame(age: number) {
  return Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Kai', age, pronouns: 'they' },
  });
}

describe('world-stage-shared helpers', () => {
  it('clamps joystick vectors to unit radius', () => {
    expect(computeJoystickVector(50, 50, { left: 0, top: 0, width: 100, height: 100 })).toEqual({ x: 0, y: 0 });
    const far = computeJoystickVector(250, 50, { left: 0, top: 0, width: 100, height: 100 });
    expect(far.x).toBeCloseTo(1, 5);
    expect(far.y).toBeCloseTo(0, 5);
    const half = computeJoystickVectorFromOrigin(17, 0, { x: 0, y: 0 }, 34);
    expect(half.x).toBeCloseTo(0.5, 5);
    expect(half.y).toBeCloseTo(0, 5);
  });

  it('blocks uncensored wear state when adultAllowed is false or actor is under 18', () => {
    const minorMock = {
      player: { age: 16 },
      world: { flags: {} },
    } as unknown as Game;
    const minorWear = applyActorWearState({ game: minorMock, mutate: () => {} }, 'uncensored', true);
    expect(minorWear).not.toBe('uncensored');

    const adult = makeGame(25);
    const blocked = applyActorWearState({ game: adult, mutate: (fn) => fn(adult) }, 'uncensored', false);
    expect(blocked).not.toBe('uncensored');

    const allowed = applyActorWearState({ game: adult, mutate: (fn) => fn(adult) }, 'uncensored', true);
    expect(allowed).toBe('uncensored');
  });

  it('builds consistent staged location payloads for Scene Studio & 2D Studio', () => {
    const g = makeGame(25);
    const payload = buildStagedLocationPayload({
      game: g,
      roomId: 'living',
      isOutside: true,
      insideBuilding: false,
      me: { id: g.player.id, name: 'Kai', x: 10, y: 0, z: 20, yawRad: 0.4, motion: 'walk' },
      npcs: [{ id: 'npc-1', name: 'Bo', x: 15, y: 0, z: 16, yawRad: -0.2 }],
      paletteOf: () => ({ dressState: 'clothed' }) as never,
      relativeOutdoorCoords: true,
    });
    expect(payload).not.toBeNull();
    expect(payload?.mode).toBe('exterior');
    expect(payload?.roomId).toBeNull();
    expect(payload?.actors).toHaveLength(2);
    expect(payload?.actors[0]).toMatchObject({ x: 0, z: 0, clip: 'walk', wear: 'clothed' });
    expect(payload?.actors[1]).toMatchObject({ x: 2.5, z: -2, clip: 'idle', wear: 'clothed' });
  });

  it('formats long 2D actor labels cleanly on word boundaries', () => {
    expect(formatActorLabel2D('Kai')).toBe('Kai');
    const long = formatActorLabel2D('Dr. Bartholomew Alexander Montgomery III', 24);
    expect(long.length).toBeLessThanOrEqual(24);
    expect(long).toBe('Dr. Bartholomew');
  });
});
