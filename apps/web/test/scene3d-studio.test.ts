import { describe, expect, it } from 'vitest';
import { BUILTIN_FURNITURE, designUses, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  computeShotPreset,
  createDefaultScene3DProject,
  lerpAngleDeg,
  parseScene3DProject,
  freeSpot,
  propSpots,
  sampleActorTrack,
  sampleCameraTrack,
  serializeScene3DProject,
} from '../src/lib/scene3d/scene3d-types';
import {
  canUseWearMode,
  listLocationsForWorld,
  listStudioWorldPacks,
  resolveStudioWorldGame,
  sync2DLayersTo3DActors,
} from '../src/lib/scene3d/scene3d-bridge';
import { initial } from '../src/lib/scene2d/project';

describe('3D Scene Studio types & interpolation', () => {
  const pal = rigPaletteFromVisualSpec({}, { actorId: 'test', age: 24, dressState: 'clothed' });

  it('keeps furniture with the scene, cleans it, and has places to sit on it', () => {
    const design = structuredClone(BUILTIN_FURNITURE.starters().find((q) => q.id === 'armchair')!.design);
    const project = createDefaultScene3DProject(pal);
    const at = { label: 'Chair', x: 2, y: 0, z: 1, yawDeg: 0, scale: 1 };
    project.props = [
      { id: 'a', ...at, design },
      { id: 'b', ...at, yawDeg: 90, design },
      { id: 'c', ...at, design: { parts: 'nonsense' } as never },
    ];
    const read = parseScene3DProject(JSON.stringify(project));
    expect(read.props[0]!.design).toEqual(design);
    expect(read.props[2]!.design).toBeUndefined();
    const clear = freeSpot({ actors: [], props: read.props.slice(0, 2) }, 1, 1);
    expect(Math.hypot(clear.x - 2, clear.z - 1)).toBeGreaterThan(0.8);
    const beside = freeSpot({ actors: [{ ...project.actors[0]!, keys: [{ ...project.actors[0]!.keys[0]!, x: 0, z: 0 }] }], props: [] }, 1, 1);
    expect(Math.hypot(beside.x, beside.z)).toBeGreaterThan(0.8);
    const spots = propSpots(read.props);
    const [a, b] = ['a', 'b'].map((id) => spots.find((q) => q.id.startsWith(`${id}:sit`))!);
    expect(a).toMatchObject({ kind: 'couch', suggestedClip: 'seated', yawDeg: 0, y: 0 });
    // The height of the seat goes with the actor, and into the file.
    expect(a!.seatM).toBeCloseTo(designUses(design).find((u) => u.kind === 'sit')!.y, 2);
    const actor = { ...project.actors[0]!, keys: [{ ...project.actors[0]!.keys[0]!, seatM: a!.seatM }] };
    const again = parseScene3DProject(JSON.stringify({ ...project, actors: [actor] }));
    expect(sampleActorTrack(again.actors[0]!, 40).seatM).toBe(a!.seatM);
    expect(b!.yawDeg).toBe(90);
    // A quarter turn carries the front of the seat from +z round to +x.
    expect(b!.x - 2).toBeCloseTo(a!.z - 1, 1);
    expect(spots.some((q) => q.id.startsWith('c'))).toBe(false);
  });

  it('round-trips .lifesim-scene3d.json and rejects malformed input', () => {
    const proj = createDefaultScene3DProject(pal);
    const json = serializeScene3DProject(proj);
    const parsed = parseScene3DProject(json);
    expect(parsed.format).toBe('lifesim-scene3d');
    expect(parsed.version).toBe(1);
    expect(parsed.actors.length).toBe(1);
    expect(parsed.cameraKeys.length).toBe(2);
    expect(() => parseScene3DProject('{"format":"wrong"}')).toThrow();
    expect(() => parseScene3DProject('not json')).toThrow();
  });

  it('interpolates actor and camera keyframes with smooth, linear, cut and shortest-angle yaw', () => {
    expect(Math.round(lerpAngleDeg(350, 10, 0.5)) % 360).toBe(0);
    const actor = createDefaultScene3DProject(pal).actors[0]!;
    actor.keys = [
      { frame: 0, x: 0, y: 0, z: 0, yawDeg: 0, clip: 'idle', expression: 'neutral', easing: 'linear' },
      { frame: 10, x: 2, y: 0, z: 4, yawDeg: 90, clip: 'walk', expression: 'happy', easing: 'cut' },
      { frame: 20, x: 10, y: 0, z: 10, yawDeg: 180, clip: 'idle', expression: 'sad', easing: 'smooth' },
    ];
    const mid = sampleActorTrack(actor, 5);
    expect(mid.x).toBeCloseTo(1, 3);
    expect(mid.z).toBeCloseTo(2, 3);
    expect(mid.yawDeg).toBeCloseTo(45, 3);
    const held = sampleActorTrack(actor, 15);
    expect(held.x).toBeCloseTo(2, 3);

    const camMid = sampleCameraTrack(
      [
        { frame: 0, pos: [0, 2, 4], target: [0, 1, 0], fov: 40, transition: 'linear' },
        { frame: 10, pos: [4, 2, 8], target: [2, 1, 0], fov: 50, transition: 'linear' },
      ],
      5,
    );
    expect(camMid.pos).toEqual([2, 2, 6]);
    expect(camMid.fov).toBeCloseTo(45, 3);
  });

  it('computes finite framing presets for wide, medium, closeup, ots and two-shot', () => {
    const actors = [
      { x: -0.5, y: 0, z: 0, yawDeg: 15 },
      { x: 0.7, y: 0, z: 0.2, yawDeg: 195 },
    ];
    for (const preset of ['wide', 'medium', 'closeup', 'ots', 'two-shot'] as const) {
      const shot = computeShotPreset(preset, actors);
      expect(shot.pos.every(Number.isFinite)).toBe(true);
      expect(shot.target.every(Number.isFinite)).toBe(true);
      expect(shot.fov).toBeGreaterThanOrEqual(20);
      expect(shot.fov).toBeLessThanOrEqual(75);
    }
  });
});

describe('3D Scene Studio world bridge', () => {
  it('lists all 13 built-in world packs and resolves real indoor & exterior locations', () => {
    const packs = listStudioWorldPacks(null);
    expect(packs.length).toBeGreaterThanOrEqual(13);
    const game = resolveStudioWorldGame(packs[0]!.id, null);
    expect(game).toBeTruthy();
    const locs = listLocationsForWorld(game, packs[0]!.id);
    expect(locs.some((l) => l.mode === 'interior')).toBe(true);
    expect(locs.some((l) => l.mode === 'exterior')).toBe(true);
  });

  it('syncs 2D layers into 3D actors and enforces the age gate on wear modes', () => {
    const under = rigPaletteFromVisualSpec({}, { actorId: 'minor', age: 16, dressState: 'clothed' });
    expect(canUseWearMode(under, 'uncensored')).toBe(false);
    expect(canUseWearMode(under, 'basewear')).toBe(true);

    const proj2d = initial();
    const synced = sync2DLayersTo3DActors(proj2d.layers, []);
    expect(synced.length).toBeGreaterThanOrEqual(1);
    expect(synced[0]!.name).toBeTruthy();
    expect(synced[0]!.wear).toBe('clothed');

    // Regression: Rowan (id:1) + Mira (id:2) synced against seeded [{ id: 'actor-1', name: 'Mira' }] must have unique IDs
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'actor-1', age: 24, dressState: 'clothed' });
    const seeded = createDefaultScene3DProject(pal).actors;
    const syncedWithSeed = sync2DLayersTo3DActors(proj2d.layers, seeded);
    expect(syncedWithSeed.length).toBe(2);
    expect(new Set(syncedWithSeed.map((a) => a.id)).size).toBe(syncedWithSeed.length);
  });
});
