import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUNDLED_MODS, DEFAULT_MODS, roomsOfPlace } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildArchitecturalRoom, resolveRoomTemplateKind } from '../src/lib/world/room-architect';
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
});
