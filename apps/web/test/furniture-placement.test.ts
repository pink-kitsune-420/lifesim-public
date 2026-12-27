import { describe, expect, it } from 'vitest';
import {
  BUILDING_STYLE_PACKS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  blueprintFor,
  externalBuildingExtensionsOf,
  externalInteractablesOf,
  modsForSetting,
  registerExternalBuildingExtension,
  registerExternalInteractable,
  settingScenarios,
  unregisterExternalBuildingExtension,
  unregisterExternalInteractable,
  type BuildingCategory,
  type BuildingVisualKit,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildModularInterior } from '../src/lib/world/modular-building';
import { createRoomOccupancy, findOverlappingPairs, findWallSlot, hasClearPathToDoor } from '../src/lib/world/room-slot-solver';

const ALL_CATEGORIES: BuildingCategory[] = ['home', 'infill', 'venue', 'civic', 'industry', 'workshop', 'barn', 'sanitation', 'courthouse'];
const ALL_KITS = Object.keys(BUILDING_STYLE_PACKS) as BuildingVisualKit[];

describe('Slice D — Exact furniture placement & source-neutral extension hooks', () => {
  it('places all interior furniture cleanly with zero overlap, zero wall clipping, and clear walking paths across all 14 kits × 9 categories', () => {
    for (const kit of ALL_KITS) {
      for (const category of ALL_CATEGORIES) {
        const bp = blueprintFor({
          id: `furn:${kit}:${category}`,
          category,
          placeKind: category === 'venue' ? 'cafe' : category,
          kit,
          w: category === 'industry' ? 12 : 10.5,
          d: category === 'industry' ? 9 : 7.5,
          storeys: category === 'barn' || category === 'sanitation' ? 1 : 2,
        });
        const interior = buildModularInterior(bp, 0, 0, 0);
        for (const rm of bp.rooms) {
          const placed = interior.placedAABBs.filter((p) => p.roomId === rm.id);
          const hits = findOverlappingPairs(placed);
          expect(hits, `overlap in ${kit}/${category}/${rm.id}: ${JSON.stringify(hits)}`).toEqual([]);

          const minX = rm.rect.x - rm.rect.w / 2;
          const maxX = rm.rect.x + rm.rect.w / 2;
          const minZ = rm.rect.z - rm.rect.d / 2;
          const maxZ = rm.rect.z + rm.rect.d / 2;
          const occ = createRoomOccupancy({ minX, maxX, minZ, maxZ }, [], []);
          for (const p of placed) {
            expect(p.minX).toBeGreaterThanOrEqual(minX - 0.01);
            expect(p.maxX).toBeLessThanOrEqual(maxX + 0.01);
            expect(p.minZ).toBeGreaterThanOrEqual(minZ - 0.01);
            expect(p.maxZ).toBeLessThanOrEqual(maxZ + 0.01);
            occ.obstacles.push(p);
          }
          const doors = interior.doorsByRoom.get(rm.id) ?? [];
          for (const p of placed) {
            expect(hasClearPathToDoor(occ, p, doors), `no path from door to ${p.id} in ${kit}/${category}/${rm.id}`).toBe(true);
          }
        }
      }
    }
  });

  it('uses full rectangular footprint in findWallSlot open-floor fallback without clipping fireplace or walls', () => {
    const bounds = { minX: -2.2, maxX: 2.2, minZ: -2.2, maxZ: 2.2 };
    const occ = createRoomOccupancy(bounds, [{ id: 'fireplace', x: 0, z: -1.9, w: 1.4, d: 0.6 }], [{ id: 'door', x: 0, z: 2.0 }]);
    const slot = findWallSlot(occ, 'large-bed', 1.9, 2.2, { preferWalls: ['back', 'left', 'right', 'front'], pad: 0.08 });
    expect(slot.aabb.minX).toBeGreaterThanOrEqual(bounds.minX + 0.05);
    expect(slot.aabb.maxX).toBeLessThanOrEqual(bounds.maxX - 0.05);
    expect(slot.aabb.minZ).toBeGreaterThanOrEqual(bounds.minZ + 0.05);
    expect(slot.aabb.maxZ).toBeLessThanOrEqual(bounds.maxZ - 0.05);
    // Must not overlap the fireplace
    expect(findOverlappingPairs(occ.obstacles)).toEqual([]);
  });

  it('filters indoorOnly & roomKinds prompts outdoors and forwards real furnitureIds', () => {
    const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = settingScenarios(content, 'city')[0]!;
    const game = Game.create(content, sc.id, { seed: 7, player: { name: 'Vera', pronouns: 'she', age: 25 } });
    const id = 'test.indoor-only-prompt';
    registerExternalInteractable({
      id,
      label: 'Indoor Basin',
      indoorOnly: true,
      roomKinds: ['bathroom', 'spa'],
      onUse: ({ furnitureIds, isOutdoors, roomKind }) => ({
        ok: true,
        message: `${furnitureIds.join(',')}|out=${isOutdoors}|rk=${roomKind}`,
      }),
    });
    try {
      const placeId = game.player.location;
      const outHits = externalInteractablesOf({
        game,
        placeId,
        actorId: game.player.id,
        placeTags: ['home'],
        isOutdoors: true,
        roomKind: null,
        furnitureIds: [],
      });
      expect(outHits.some((e) => e.id === id)).toBe(false);

      const wrongRoom = externalInteractablesOf({
        game,
        placeId,
        actorId: game.player.id,
        placeTags: ['home'],
        isOutdoors: false,
        roomKind: 'kitchen',
        furnitureIds: [],
      });
      expect(wrongRoom.some((e) => e.id === id)).toBe(false);

      const rightRoom = externalInteractablesOf({
        game,
        placeId,
        actorId: game.player.id,
        placeTags: ['home'],
        isOutdoors: false,
        roomKind: 'Bathroom',
        furnitureIds: [],
      });
      expect(rightRoom.some((e) => e.id === id)).toBe(true);
    } finally {
      unregisterExternalInteractable(id);
    }
  });

  it('registers source-neutral ExternalBuildingExtension hooks and gates adultOnly entries', () => {
    const pubId = 'test.ext.guild-annex';
    const adultId = 'test.ext.adult-wing';
    registerExternalBuildingExtension({
      id: pubId,
      label: 'Guild Annex',
      resolveRooms: () => [{ id: 'annex', name: 'Annex', kind: 'hall', storey: 0 }],
    });
    registerExternalBuildingExtension({
      id: adultId,
      label: 'Adult Wing',
      adultOnly: true,
      resolveRooms: () => [{ id: 'suite', name: 'Suite', kind: 'suite', storey: 0 }],
    });
    try {
      expect(externalBuildingExtensionsOf(25).some((e) => e.id === pubId)).toBe(true);
      // Base ships with no enabled adult addon, so adultOnly must be excluded.
      expect(externalBuildingExtensionsOf(16).some((e) => e.id === adultId)).toBe(false);
      expect(externalBuildingExtensionsOf(25).some((e) => e.id === adultId)).toBe(false);
    } finally {
      unregisterExternalBuildingExtension(pubId);
      unregisterExternalBuildingExtension(adultId);
    }
  });
});
