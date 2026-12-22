import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, resolveArtStyle, roomsOfPlace } from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import {
  WORLD_VIEW_MODE_STORAGE_KEY,
  WORLD_VIEW_MODES,
  isTurnFriendlyWorldMode,
  isWalkableWorldMode,
  isWorldViewMode,
  persistWorldViewMode,
  readStoredWorldViewMode,
  type WorldViewMode,
} from '../src/lib/world/world-view-mode';
import { WorldController } from '../src/lib/world/world-controller';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import {
  actorRigCacheKey,
  hitTestWorldActor2D,
  postureToBodyLoop,
  postureToPoseId,
  projectWorldStageSnapshot,
  resolveActorPaletteForWorld,
  roomMeterToSideScreen,
  roomMeterToTopDown,
  safeWorldDressState,
  topDownToRoomMeter,
  yawToCardinal,
  yawToSideFacing,
} from '../src/components/world/world-stage-state';

function createLindenGame(seed = 42) {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  const scenario = content.scenarios.all()[0]!.id;
  return {
    content,
    game: Game.create(content, scenario, {
      player: { name: 'Robin', age: 24, pronouns: 'they', visualLook: { speciesModel: 'anthro-canine' } },
      seed,
    }),
  };
}

describe('Phase E — WorldViewMode catalog & persistence', () => {
  it('supports all 7 unified world presentation modes with expected labels', () => {
    const ids = WORLD_VIEW_MODES.map((m) => m.id);
    expect(ids).toEqual(['text', 'hybrid', '3d', '2.5d', 'side-2d', 'top-down', 'vn']);
    // Preserve exact labels used by existing e2e/world-iso-snap.spec.ts
    expect(WORLD_VIEW_MODES.find((m) => m.id === '3d')?.label).toBe('3D World');
    expect(WORLD_VIEW_MODES.find((m) => m.id === '2.5d')?.label).toBe('2.5D World');

    for (const id of ids) expect(isWorldViewMode(id)).toBe(true);
    expect(isWorldViewMode('invalid-mode')).toBe(false);
    expect(isWorldViewMode(null)).toBe(false);
  });

  it('classifies turn-friendly vs walkable modes coherently', () => {
    expect(isTurnFriendlyWorldMode('text')).toBe(true);
    expect(isTurnFriendlyWorldMode('vn')).toBe(true);
    expect(isTurnFriendlyWorldMode('hybrid')).toBe(false);
    expect(isTurnFriendlyWorldMode('3d')).toBe(false);
    expect(isTurnFriendlyWorldMode('2.5d')).toBe(false);
    expect(isTurnFriendlyWorldMode('side-2d')).toBe(false);
    expect(isTurnFriendlyWorldMode('top-down')).toBe(false);

    expect(isWalkableWorldMode('hybrid')).toBe(true);
    expect(isWalkableWorldMode('3d')).toBe(true);
    expect(isWalkableWorldMode('2.5d')).toBe(true);
    expect(isWalkableWorldMode('side-2d')).toBe(true);
    expect(isWalkableWorldMode('top-down')).toBe(true);
    expect(isWalkableWorldMode('text')).toBe(false);
    expect(isWalkableWorldMode('vn')).toBe(false);
  });

  it('persists and reads WorldViewMode safely from storage', () => {
    const bag = new Map<string, string>();
    const store = {
      getItem: (k: string) => bag.get(k) ?? null,
      setItem: (k: string, v: string) => void bag.set(k, v),
    };
    expect(readStoredWorldViewMode(store)).toBe('text');
    for (const mode of ['hybrid', '3d', '2.5d', 'side-2d', 'top-down', 'vn', 'text'] as WorldViewMode[]) {
      persistWorldViewMode(mode, store);
      expect(bag.get(WORLD_VIEW_MODE_STORAGE_KEY)).toBe(mode);
      expect(readStoredWorldViewMode(store)).toBe(mode);
    }
    bag.set(WORLD_VIEW_MODE_STORAGE_KEY, 'corrupt-value');
    expect(readStoredWorldViewMode(store)).toBe('text');
  });
});

describe('Phase E — world-stage-state projection, safety & determinism', () => {
  it('enforces ADULT_AGE = 18 + adultAllowed + uncensored dress gate across modes', () => {
    expect(safeWorldDressState('uncensored', ADULT_AGE - 1, true)).toBe('clothed');
    expect(safeWorldDressState('uncensored', ADULT_AGE, false)).toBe('clothed');
    expect(safeWorldDressState('uncensored', undefined, true)).toBe('clothed');
    expect(safeWorldDressState('uncensored', ADULT_AGE, true)).toBe('uncensored');
    expect(safeWorldDressState('basewear', 16, false)).toBe('basewear');
    expect(safeWorldDressState('clothed', 24, true)).toBe('clothed');
  });

  it('projects room, actors, species, landmarks, RenderStyle, and cadence without mutating Game', () => {
    const { content, game } = createLindenGame(77);
    const beforeWorld = JSON.stringify(game.world);
    const beforeLog = JSON.stringify(game.log);
    const ctrl = new WorldController(game, 'clothed');
    const zone = ctrl.getZone();
    const place = game.world.places[game.player.location]!;
    const stations = buildRoomActivityStations(place, zone.room, zone);
    const style = resolveArtStyle('soft-anime-cel');

    const snap = projectWorldStageSnapshot({
      game,
      zone,
      playerActor: ctrl.getPlayer(),
      secondaryActors: ctrl.getNpcsInRoom(),
      stations,
      artStyle: style,
      wearMode: 'uncensored',
      adultAllowed: false,
      cadenceOverride: '12fps',
    });

    expect(snap.placeId).toBe(place.id);
    expect(snap.roomId).toBe(zone.room.id);
    expect(snap.rooms.length).toBe(roomsOfPlace(place).length);
    expect(snap.actors.some((a) => a.isPlayer)).toBe(true);
    const playerStage = snap.actors.find((a) => a.isPlayer)!;
    // Adult gate blocked uncensored when adultAllowed === false
    expect(playerStage.palette.dressState).toBe('clothed');
    expect(snap.cadencePolicy.cadence).toBe('12fps');
    expect(snap.renderStyle.id).toBeTruthy();

    // Pure projection never mutates simulation state and replay stays identical
    expect(JSON.stringify(game.world)).toBe(beforeWorld);
    expect(JSON.stringify(game.log)).toBe(beforeLog);
    const replayed = Game.replay(content, game.log);
    expect(replayed.world).toEqual(game.world);
  });

  it('resolves distinct palettes for player vs synthetic companions and computes stable cache keys', () => {
    const { game } = createLindenGame(99);
    const ctrl = new WorldController(game, 'clothed');
    const player = ctrl.getPlayer();
    const pPal = resolveActorPaletteForWorld(game, player, 'clothed', false);
    const cPal = resolveActorPaletteForWorld(game, { id: 'comp-1', name: 'Companion A', kind: 'companion', wearMode: 'clothed' }, undefined, false);
    expect(actorRigCacheKey(player, pPal, 'modern-anime-cel')).not.toBe(
      actorRigCacheKey({ id: 'comp-1', name: 'Companion A' }, cPal, 'modern-anime-cel'),
    );
    expect(pPal.dressState).toBe('clothed');
    expect(cPal.dressState).toBe('clothed');
  });

  it('maps postures, facings, side/top-down coordinates, and hit-testing cleanly', () => {
    expect(postureToBodyLoop('stand', 'idle')).toBe('idle');
    expect(postureToBodyLoop('stand', 'walk')).toBe('walk');
    expect(postureToBodyLoop('stand', 'run')).toBe('run');
    expect(postureToBodyLoop('sit', 'idle')).toBe('seated');
    expect(postureToBodyLoop('lie', 'idle')).toBe('lying');
    expect(postureToBodyLoop('kneel', 'idle')).toBe('kneeling');
    expect(postureToPoseId('sit', 'idle')).toBe('sit-couch-relax');

    expect(yawToSideFacing(Math.PI / 2)).toBe(1);
    expect(yawToSideFacing(-Math.PI / 2)).toBe(-1);
    expect(yawToCardinal(0)).toBe('s');
    expect(yawToCardinal(Math.PI)).toBe('n');
    expect(yawToCardinal(Math.PI / 2)).toBe('e');
    expect(yawToCardinal((3 * Math.PI) / 2)).toBe('w');

    const bounds = { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5, heightM: 2.9 };
    const td = roomMeterToTopDown(1.2, -0.8, bounds, 30, 800, 500);
    const back = topDownToRoomMeter(td.px, td.py, bounds, 30, 800, 500);
    expect(back.x).toBeCloseTo(1.2, 4);
    expect(back.z).toBeCloseTo(-0.8, 4);

    const near = roomMeterToSideScreen(0, -2, bounds, 800, 500, 0);
    const fore = roomMeterToSideScreen(0, 2, bounds, 800, 500, 0);
    expect(fore.sy).toBeGreaterThan(near.sy);
    expect(fore.depthScale).toBeGreaterThan(near.depthScale);

    const hit = hitTestWorldActor2D(105, 110, [
      { id: 'back', kind: 'npc', x: 100, y: 100, radiusX: 25, radiusY: 40 },
      { id: 'front', kind: 'npc', x: 102, y: 105, radiusX: 25, radiusY: 40 },
    ]);
    expect(hit?.id).toBe('front');
    expect(hitTestWorldActor2D(400, 400, [{ id: 'a', kind: 'npc', x: 100, y: 100, radiusX: 20, radiusY: 20 }])).toBeNull();
  });
});
