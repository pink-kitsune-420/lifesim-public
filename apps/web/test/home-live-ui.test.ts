import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_POSES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  cancelHomeLive,
  cancelLiveInteraction,
  liveInteractionOf,
  startBedLive,
  startCouchLive,
  startGroomingLive,
  startLaundryLive,
  startTidyLive,
  startWardrobeLive,
  toggleBedBlanket,
} from '@lifesim/bundled';
import { Game, loadMods, type Place, type RoomDef } from '@lifesim/engine';
import { actProps } from '../src/lib/world/act-props';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import { LiveStation3DProps, compute2DStationHotspots } from '../src/lib/world/live-station-raycast';
import { WorldController } from '../src/lib/world/world-controller';

function makeGame() {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Riley', pronouns: 'they', age: 25 },
  });
}

describe('Slice 10 — home live 3D/2D props, hotspots, and room stations', () => {
  it('builds zero-idle-triangle 3D props and 2D hotspots for all 6 home domains and disposes cleanly when idle', () => {
    const g = makeGame();
    const pid = g.player.id;
    const scene = new THREE.Scene();
    const props = new LiveStation3DProps();
    const pos = { x: 0, y: 0, z: 0, yawRad: 0 };

    // Idle: zero meshes / zero pickables
    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);
    expect(compute2DStationHotspots(g, null, { x: 100, y: 100 })).toEqual([]);

    const starters: readonly [boolean, () => unknown][] = [
      [
        false,
        () => {
          startBedLive(g, pid);
          toggleBedBlanket(g, pid, true);
        },
      ],
      [true, () => startGroomingLive(g, pid, { activity: 'mirror' })],
      [true, () => startWardrobeLive(g, pid)],
      [true, () => startLaundryLive(g, pid)],
      [true, () => startTidyLive(g, pid)],
      [true, () => startCouchLive(g, pid, { prop: 'tv' })],
    ];

    for (const [hasPickable, start] of starters) {
      start();
      const live = liveInteractionOf(g.world, pid);
      expect(live).not.toBeNull();
      props.sync(scene, g, live, pos);
      expect(props.active).toBe(hasPickable);
      expect(props.group.children.length).toBeGreaterThan(0);
      const hotspots = compute2DStationHotspots(g, live, { x: 200, y: 200 });
      expect(hotspots.length).toBeGreaterThan(0);
      cancelHomeLive(g, pid);
      cancelLiveInteraction(g, pid);
    }

    // Disposed cleanly when back to idle
    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);
    expect(props.group.parent).toBeNull();
  });

  it('produces valid procedural PropPart[] geometry for all 6 new home RigPropKinds', () => {
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    const kinds = ['mirror-vanity', 'wardrobe-doors', 'lounge-mug', 'lounge-phone', 'lounge-tv'] as const;
    for (const prop of kinds) {
      const built = actProps({ pose: BUILTIN_POSES['studio-stand'], prop, value: 0.7, active: true, items: [] }, hands, null, 1.2);
      expect(built.held.length + built.worktop.length).toBeGreaterThan(0);
    }
  });

  it('places live home stations in bedroom, bathroom, laundry, and home living room with medieval labels', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    const zone = ctrl.getZone();
    const place = g.world.places[g.player.location]!;
    const makeRoom = (id: string, kind: RoomDef['kind']): RoomDef => ({
      id,
      name: id,
      kind,
      description: id,
      tags: [],
    });

    const bedroom = buildRoomActivityStations(place as Place, makeRoom('bedroom', 'bedroom'), zone);
    expect(bedroom.some((s) => s.kind === 'sleep')).toBe(true);
    expect(bedroom.some((s) => s.kind === 'wardrobe')).toBe(true);

    const bedroomMed = buildRoomActivityStations(place as Place, makeRoom('bedroom', 'bedroom'), zone, 'medieval');
    expect(bedroomMed.find((s) => s.id === 'bedroom:wardrobe')?.label).toBe('Clothes chest');

    const bath = buildRoomActivityStations(place as Place, makeRoom('bathroom', 'bathroom'), zone);
    expect(bath.some((s) => s.kind === 'grooming')).toBe(true);
    expect(bath.some((s) => s.kind === 'wash')).toBe(true);
    expect(bath.some((s) => s.kind === 'laundry')).toBe(true);

    const laundry = buildRoomActivityStations(place as Place, makeRoom('laundry', 'laundry'), zone);
    expect(laundry.some((s) => s.kind === 'laundry')).toBe(true);

    const living = buildRoomActivityStations(place as Place, makeRoom('living', 'living'), zone);
    expect(living.some((s) => s.kind === 'couch')).toBe(true);
    expect(living.some((s) => s.kind === 'tidy')).toBe(true);
  });
});
