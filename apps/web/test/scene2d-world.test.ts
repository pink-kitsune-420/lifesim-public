import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { defaultWorldScene2D, initial, readProject } from '../src/lib/scene2d/project';
import { listWorld2DHotspots, worldZFromScreenY, computeActor2DAutoFit } from '../src/lib/scene2d/world-stage-2d';
import {
  consumeScene2DHandoff,
  listLocationsForWorld,
  listStudioWorldPacks,
  resolveStudioWorldGame,
  stageCurrentWorldLocation2D,
  syncWorldLocation2DTo3D,
  syncWorldLocation3DTo2D,
} from '../src/lib/scene3d/scene3d-bridge';
import { createDefaultScene3DProject } from '../src/lib/scene3d/scene3d-types';

describe('2D Stage live in-game world', () => {
  it('defaults initial() to in-game 2D world while remaining backwards-compatible with legacy harbor JSON', () => {
    const proj = initial();
    expect(proj.backdrop).toBe('world');
    expect(proj.worldScene).toBeTruthy();
    expect(proj.worldScene?.view).toBe('side-2d');
    expect(proj.worldScene?.depthSort).toBe(true);

    // Round-trip modern worldScene project
    expect(readProject(JSON.stringify(proj))).toEqual(proj);

    // Legacy JSON saved without worldScene on harbor backdrop stays 100% valid
    const legacy = { ...proj, backdrop: 'harbor' };
    delete (legacy as { worldScene?: unknown }).worldScene;
    const parsedLegacy = readProject(JSON.stringify(legacy));
    expect(parsedLegacy.backdrop).toBe('harbor');
    expect(parsedLegacy.worldScene).toBeUndefined();
  });

  it('clamps out-of-range worldScene fields safely on import', () => {
    const proj = initial();
    const raw = {
      ...proj,
      worldScene: {
        ...defaultWorldScene2D(),
        tilt: 9,
        zoom: 0.1,
        panX: 99,
        panY: -99,
        timeMinutes: 2500,
      },
    };
    const parsed = readProject(JSON.stringify(raw));
    expect(parsed.worldScene?.tilt).toBe(1);
    expect(parsed.worldScene?.zoom).toBe(0.5);
    expect(parsed.worldScene?.panX).toBe(12);
    expect(parsed.worldScene?.panY).toBe(-8);
    expect(parsed.worldScene?.timeMinutes).toBe(1439);
  });

  it('returns finite furniture snap hotspots and monotonic depth projection for indoor rooms', () => {
    const packs = listStudioWorldPacks(null);
    const game = resolveStudioWorldGame(packs[0]!.id, null);
    expect(game).toBeTruthy();
    const locs = listLocationsForWorld(game, packs[0]!.id);
    const indoor = locs.find((l) => l.mode === 'interior')!;
    const ws = {
      ...defaultWorldScene2D(),
      packId: packs[0]!.id,
      placeId: indoor.placeId,
      roomId: indoor.roomId,
      mode: 'interior' as const,
      label: indoor.label,
    };
    const spots = listWorld2DHotspots(ws, 1280, 720, game);
    expect(spots.length).toBeGreaterThanOrEqual(1);
    for (const s of spots) {
      expect(s.xPct).toBeGreaterThanOrEqual(6);
      expect(s.xPct).toBeLessThanOrEqual(94);
      expect(s.yPct).toBeGreaterThanOrEqual(22);
      expect(s.yPct).toBeLessThanOrEqual(94);
    }
    const proj = { s: 120, kz: 0.3, ky: 1, ox: 640, oy: 560 };
    expect(worldZFromScreenY(proj, 600)).toBeGreaterThan(worldZFromScreenY(proj, 400));
    expect(computeActor2DAutoFit(ws)).toBeGreaterThanOrEqual(0.58);
    expect(computeActor2DAutoFit(ws)).toBeLessThanOrEqual(1.35);
  });

  it('syncs world location/time/weather cleanly between 2D Stage and 3D Stage', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'sync-test', age: 25, dressState: 'clothed' });
    const proj3d = createDefaultScene3DProject(pal);
    const ws = {
      ...defaultWorldScene2D(),
      packId: 'fantasy',
      placeId: 'tavern',
      roomId: 'main',
      mode: 'interior' as const,
      label: 'Tavern — Common Room',
      timeMinutes: 1320,
      weather: 'rain' as const,
      view: 'angled-2d' as const,
      tilt: 0.5,
      zoom: 1.25,
    };
    syncWorldLocation2DTo3D(ws, proj3d);
    expect(proj3d.location.packId).toBe('fantasy');
    expect(proj3d.location.placeId).toBe('tavern');
    expect(proj3d.atmosphere.timeMinutes).toBe(1320);
    expect(proj3d.atmosphere.weather).toBe('rain');

    proj3d.atmosphere.timeMinutes = 420;
    proj3d.atmosphere.weather = 'snow';
    const back = syncWorldLocation3DTo2D(proj3d, ws);
    expect(back.timeMinutes).toBe(420);
    expect(back.weather).toBe('snow');
    expect(back.view).toBe('angled-2d');
    expect(back.tilt).toBe(0.5);
    expect(back.zoom).toBe(1.25);
  });

  it('preserves view angle, tilt, zoom, weather, and cast across Stage Here (2D Studio) handoff', () => {
    const packs = listStudioWorldPacks(null);
    const game = resolveStudioWorldGame(packs[0]!.id, null)!;
    const place = Object.values(game.world.places)[0]!;
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'p1', age: 26, dressState: 'clothed' });
    stageCurrentWorldLocation2D({
      game,
      place,
      roomId: null,
      mode: 'exterior',
      worldX: 4,
      worldZ: -2,
      view: 'top-down',
      tilt: 1,
      zoom: 1.4,
      timeMinutes: 990,
      weather: 'rain',
      actors: [{ id: 'p1', name: 'Alex', palette: pal, x: 0, y: 0, z: 0, yawRad: 0.5, clip: 'walk' }],
    });
    const payload = consumeScene2DHandoff();
    expect(payload).toBeTruthy();
    expect(payload?.worldScene.packId).toBe('active-save');
    expect(payload?.worldScene.view).toBe('top-down');
    expect(payload?.worldScene.tilt).toBe(1);
    expect(payload?.worldScene.zoom).toBe(1.4);
    expect(payload?.worldScene.weather).toBe('rain');
    expect(payload?.layers[0]?.name).toBe('Alex');
    expect(consumeScene2DHandoff()).toBeNull();
  });
});
