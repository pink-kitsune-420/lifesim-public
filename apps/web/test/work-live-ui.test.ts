import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_POSES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  cancelLiveInteraction,
  cancelWorkLive,
  liveInteractionOf,
  startCafeBarLive,
  startDeskLive,
  startWorkstationLive,
  startWorkoutLive,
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
    seed: 109,
    player: { name: 'Casey', pronouns: 'they', age: 26 },
  });
}

describe('Slice 11 — work live 3D/2D props, hotspots, and room stations', () => {
  it('builds zero-idle-triangle 3D props and 2D hotspots for all 4 work domains and disposes cleanly when idle', () => {
    const g = makeGame();
    const pid = g.player.id;
    const scene = new THREE.Scene();
    const props = new LiveStation3DProps();
    const pos = { x: 0, y: 0, z: 0, yawRad: 0 };

    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);

    const starters = [
      () => startWorkstationLive(g, pid, { workstationDefId: 'ws.smelter' }),
      () => startCafeBarLive(g, pid, { mode: 'barista' }),
      () => startDeskLive(g, pid, { mode: 'computer' }),
      () => startWorkoutLive(g, pid, { mode: 'weights' }),
    ];

    for (const start of starters) {
      start();
      const live = liveInteractionOf(g.world, pid);
      expect(live).not.toBeNull();
      props.sync(scene, g, live, pos);
      expect(props.active).toBe(true);
      expect(props.group.children.length).toBeGreaterThan(0);
      expect(compute2DStationHotspots(g, live, { x: 200, y: 200 }).length).toBeGreaterThan(0);
      cancelWorkLive(g, pid);
      cancelLiveInteraction(g, pid);
    }

    props.sync(scene, g, null, pos);
    expect(props.active).toBe(false);
    expect(props.group.children.length).toBe(0);
    expect(props.group.parent).toBeNull();
  });

  it('produces valid procedural PropPart[] geometry for workstation-forge, espresso-bar, and desk-terminal', () => {
    const hands = { l: { x: -0.2, y: 1.0, z: 0.3 }, r: { x: 0.2, y: 1.0, z: 0.3 } };
    for (const prop of ['workstation-forge', 'espresso-bar', 'desk-terminal'] as const) {
      const built = actProps({ pose: BUILTIN_POSES['studio-stand'], prop, value: 0.6, active: true, items: [] }, hands, null, 1.0);
      expect(built.held.length + built.worktop.length).toBeGreaterThan(0);
    }
  });

  it('places workstation in workshops, keeps cafe-counter (shop) + adds barista-bar, strips served when derelict, and adapts medieval labels', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    const zone = ctrl.getZone();
    const basePlace = g.world.places[g.player.location]!;
    const makeRoom = (id: string, kind: RoomDef['kind']): RoomDef => ({ id, name: id, kind, description: id, tags: [] });

    const ws = buildRoomActivityStations(basePlace as Place, makeRoom('shop-ws', 'workshop'), zone);
    expect(ws.some((s) => s.kind === 'workstation')).toBe(true);
    const wsMed = buildRoomActivityStations(basePlace as Place, makeRoom('shop-ws', 'workshop'), zone, 'medieval');
    expect(wsMed.find((s) => s.kind === 'workstation')?.label).toBe('Forge & Workbench');

    const cafePlace = { ...basePlace, kind: 'cafe', tags: ['cafe'] } as Place;
    const cafe = buildRoomActivityStations(cafePlace, makeRoom('main', 'hall'), zone);
    expect(cafe.some((s) => s.id === 'main:cafe-counter' && s.kind === 'shop')).toBe(true);
    expect(cafe.some((s) => s.id === 'main:barista-bar' && s.kind === 'cafe-bar')).toBe(true);

    const derelictCafe = { ...cafePlace, tags: ['cafe', 'derelict'] } as Place;
    const stripped = buildRoomActivityStations(derelictCafe, makeRoom('main', 'hall'), zone);
    expect(stripped.some((s) => s.id.endsWith(':cafe-counter') || s.id.endsWith(':barista-bar'))).toBe(false);
  });
});
