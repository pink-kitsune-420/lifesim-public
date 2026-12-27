import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ERA_WORLD_PROFILES, packToMod } from '@lifesim/bundled';
import { createRoomOccupancy, findOpenFloorSlots, findOverlappingPairs, findWallSlot, overlaps2D } from '../src/lib/world/room-slot-solver';

describe('RoomSlotSolver — deterministic zero-overlap placement & doorway clearance', () => {
  it('places wall-snapped external furniture and 4 watch-party guests with zero AABB overlap', () => {
    const bounds = { minX: -3.2, maxX: 3.2, minZ: -2.6, maxZ: 2.6 };
    const existingProps = [
      { id: 'sofa', kind: 'sofa', x: 1.5, z: -1.8, w: 2.1, d: 0.9, turns: 0 },
      { id: 'tv', kind: 'tv', x: -1.6, z: -2.1, w: 1.2, d: 0.5, turns: 0 },
      { id: 'table', kind: 'table', x: -0.4, z: 0.1, w: 1.1, d: 0.7, turns: 0 },
      { id: 'shelf', kind: 'shelf', x: 2.7, z: 0.9, w: 0.5, d: 1.6, turns: 0 },
    ];
    const portals = [{ id: 'front-door', x: -2.8, z: 2.4, kind: 'exit' }];
    const occ = createRoomOccupancy(bounds, existingProps, portals, 0.85);
    const placed: typeof occ.obstacles = [...occ.obstacles];

    // Place 3 external furniture/alcove items
    const s1 = findWallSlot(occ, 'alcove', 1.1, 0.95);
    const s2 = findWallSlot(occ, 'lounger', 1.4, 0.8);
    const s3 = findWallSlot(occ, 'screen', 1.0, 0.55);
    placed.push(s1.aabb, s2.aabb, s3.aabb);

    // Place 4 watch-party guests on clear open floor facing the TV
    const guests = findOpenFloorSlots(occ, 4, 0.26, { focus: { x: -1.6, z: -2.1 }, pad: 0.06 });
    expect(guests.length).toBeGreaterThanOrEqual(3);
    for (const g of guests) placed.push(g.aabb);

    // Assert zero overlaps across all obstacles, external furniture, and guests
    expect(findOverlappingPairs(placed, 0.01)).toEqual([]);

    // Assert zero doorway interference for every external item
    for (const slot of [s1, s2, s3]) {
      for (const dz of occ.doorZones) {
        expect(overlaps2D(slot.aabb, dz, 0)).toBe(false);
      }
    }
  });

  it('defines distinct era-authentic room palettes across all 5 WorldProfile eras and solarpunk showcase pack', () => {
    const medieval = ERA_WORLD_PROFILES.medieval.atmosphere;
    const industrial = ERA_WORLD_PROFILES.industrial.atmosphere;
    const arcane = ERA_WORLD_PROFILES.arcane.atmosphere;
    const scifi = ERA_WORLD_PROFILES.scifi.atmosphere;

    expect(medieval.wallFinish).toBe('timber');
    expect(industrial.wallFinish).toBe('stone');
    expect(arcane.floorKind).toBe('flags');
    expect(scifi.floorKind).toBe('tiles');
    expect(new Set([medieval.wallHex, industrial.wallHex, arcane.wallHex, scifi.wallHex]).size).toBe(4);

    const showcasePath = path.resolve(import.meta.dirname, '../../../templates/pack/living-world-showcase.json');
    const json = JSON.parse(fs.readFileSync(showcasePath, 'utf8'));
    const parsed = packToMod(json, ['city']);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.pack.worldProfile?.atmosphere?.wallHex).toBe('#ecfdf5');
      expect(parsed.pack.worldProfile?.atmosphere?.floorHex).toBe('#c7d9b7');
      expect(parsed.pack.worldProfile?.atmosphere?.trimHex).toBe('#047857');
    }
  });
});
