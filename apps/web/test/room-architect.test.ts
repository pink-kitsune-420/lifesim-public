import { describe, expect, it } from 'vitest';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import * as THREE from 'three';
import { BUNDLED_MODS, DEFAULT_MODS, roomsOfPlace } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildArchitecturalRoom, resolveRoomTemplateKind } from '../src/lib/world/room-architect';
import { buildScenePlan } from '../src/lib/world/scene-plan';
import { buildInteriorZone } from '../src/lib/world/world-controller';

describe('Phase 6 Room Architect & Engine-Synced Room Templates', () => {
  it('resolves distinct visual themes & room furniture for bedroom, kitchen, bathroom, cafe, gym, and clinic', () => {
    const { content } = loadMods(BUNDLED_MODS, [...DEFAULT_MODS]);
    const scenarioId = content.scenarios.all()[0]!.id;
    const game = Game.create(content, scenarioId, { seed: 1, player: { name: 'RoomTest', pronouns: 'they', age: 24 } });

    const cases = [
      { id: 'home', kind: 'home', room: { id: 'bedroom', name: 'Bedroom', kind: 'bedroom', description: 'Bedroom' }, expected: 'bedroom' },
      { id: 'k', kind: 'home', room: { id: 'kitchen', name: 'Kitchen', kind: 'kitchen', description: 'Kitchen' }, expected: 'kitchen' },
      { id: 'b', kind: 'home', room: { id: 'bathroom', name: 'Bathroom', kind: 'bathroom', description: 'Bath' }, expected: 'bathroom' },
      { id: 'c', kind: 'cafe', room: { id: 'counter', name: 'Counter', kind: 'counter', description: 'Cafe' }, expected: 'cafe' },
      { id: 'g', kind: 'gym', room: { id: 'weights', name: 'Weights', kind: 'weights', description: 'Gym' }, expected: 'gym' },
      { id: 'cl', kind: 'clinic', room: { id: 'exam', name: 'Clinic Room', kind: 'clinic', description: 'Clinic' }, expected: 'clinic' },
    ] as const;

    const themesSeen = new Set<string>();
    for (const tc of cases) {
      const place = { id: tc.id, name: tc.room.name, district: 'd', kind: tc.kind, tags: [], description: '', public: true };
      const kind = resolveRoomTemplateKind(place, tc.room);
      expect(kind).toBe(tc.expected);
      const zone = buildInteriorZone(place, tc.room);
      const built = buildArchitecturalRoom({
        mats: createWorldMaterials({ cel: false, ink: null }),
        game,
        place,
        zone,
        cameraMode: 'third-person',
        actorAge: 24,
        allowAdultProps: false,
        minute: 1320,
      });
      expect(built.theme.templateKind).toBe(tc.expected);
      themesSeen.add(`${built.theme.floorHex}:${built.theme.wallHex}`);
      built.dispose();
    }
    expect(themesSeen.size).toBe(cases.length);

    // Real home rooms from Game.create synthesize cleanly
    const homePlace = game.world.places[game.player.location];
    if (homePlace) {
      const rooms = roomsOfPlace(homePlace);
      expect(rooms.length).toBeGreaterThan(0);
    }
  });

  it('hides exactly the walls that would block a camera without perspective, at every turn', () => {
    const { content } = loadMods(BUNDLED_MODS, [...DEFAULT_MODS]);
    const game = Game.create(content, content.scenarios.all()[0]!.id, { seed: 1, player: { name: 'T', pronouns: 'they', age: 24 } });
    const place = game.world.places[game.player.location]!;
    const built = buildArchitecturalRoom({
      mats: createWorldMaterials({ cel: false, ink: null }),
      game,
      place,
      zone: buildInteriorZone(place, roomsOfPlace(place)[0]!),
      cameraMode: 'isometric-25d',
      actorAge: 24,
      allowAdultProps: false,
    });
    const wall = built.frontWallMesh.parent!;
    for (let deg = 0; deg < 360; deg += 15) {
      const toward = { x: Math.sin((deg * Math.PI) / 180), z: Math.cos((deg * Math.PI) / 180) };
      built.updateCutaway({ x: 0, z: 0 }, false, toward);
      // The front wall faces +z, so it is in the way whenever the camera is clearly on that side.
      if (Math.abs(toward.z) > 0.1) expect(wall.visible, `${deg} degrees`).toBe(toward.z < 0);
    }
    built.dispose();
  });

  it('suppresses modern screens, bookcases, radiators, and thermostats in primitive huts', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      BUNDLED_MODS.filter(
        (m) =>
          m.id === 'stone-hearth' || (!m.tags?.includes('setting') && !BUNDLED_MODS.find((s) => s.id === 'stone-hearth')?.conflicts?.includes(m.id)),
      ).map((m) => m.id),
    );
    const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'stone-hearth')!;
    const game = Game.create(content, scenario.id, { seed: 3, player: { name: 'Kora', pronouns: 'they', age: 24 } });
    const place = game.world.places[game.player.location]!;
    const room = { id: 'living', name: 'Hearth', kind: 'living', description: 'Mudbrick hut interior' };
    const zone = buildInteriorZone(place, room);
    const plan = buildScenePlan({
      kit: 'primitive',
      place,
      room,
      bounds: zone.bounds,
      portals: zone.portals,
      stations: [],
      fixtures: [],
    });
    const kinds = new Set(plan.props.map((p) => p.kind));
    expect(kinds.has('tv')).toBe(false);
    expect(kinds.has('bookcase')).toBe(false);
    expect(kinds.has('radiator')).toBe(false);
    expect(kinds.has('thermostat')).toBe(false);
    expect(kinds.has('brazier-lit')).toBe(true);

    const built = buildArchitecturalRoom({
      mats: createWorldMaterials({ cel: false, ink: null }),
      game,
      place,
      zone: { ...zone, plan },
      cameraMode: 'third-person',
      actorAge: 24,
      allowAdultProps: false,
    });
    expect(built.hasTvScreen).toBe(false);
    built.dispose();
  });

  it('hangs a television where people sit of an evening, and never in a great hall or a medieval room', () => {
    const { content } = loadMods(BUNDLED_MODS, [...DEFAULT_MODS]);
    const game = Game.create(content, content.scenarios.all()[0]!.id, { seed: 1, player: { name: 'T', pronouns: 'they', age: 24 } });
    const has = (kit: 'industrial' | 'medieval', kind: string, room: string) => {
      const place = { ...game.world.places[game.player.location]!, kind };
      const r = { id: room, name: room, kind: room, description: '' };
      const zone = buildInteriorZone(place, r);
      const plan = buildScenePlan({ kit, place, room: r, bounds: zone.bounds, portals: zone.portals, stations: [], fixtures: [] });
      const props = plan.props.filter((p) => p.kind !== 'tv');
      const mats = createWorldMaterials({ cel: false, ink: null });
      const built = buildArchitecturalRoom({ mats, game, place, zone: { ...zone, plan: { ...plan, props } }, cameraMode: 'third-person', actorAge: 24, allowAdultProps: false }); // prettier-ignore
      const { hasTvScreen, theme } = built;
      built.dispose();
      return [theme.templateKind, hasTvScreen];
    };
    expect(has('industrial', 'home', 'living')).toEqual(['living', true]);
    expect(has('industrial', 'castle', 'hall')).toEqual(['hall', false]);
    expect(has('medieval', 'home', 'living')).toEqual(['living', false]);
  });
});
