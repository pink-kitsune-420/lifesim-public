import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios, sitesOf, stepTownLife, townLifeOf } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { gatheringParts } from '../src/lib/world/gathering-props';
import { OpenWorld } from '../src/lib/world/open-world';
import { Residents } from '../src/lib/world/residents';

const makeWorld = (setting: string, seed = 61) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Iris', pronouns: 'she', age: 27 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'core-life.town-life': 'living' },
  });
};

describe('Slice 4 visual — town gathering props, dynamic OpenWorld spots & resident reactions', () => {
  it('builds rich procedural geometry (>=10 parts) for market-day and council-debate', () => {
    expect(gatheringParts('market-day').length).toBeGreaterThanOrEqual(10);
    expect(gatheringParts('council-debate').length).toBeGreaterThanOrEqual(10);
  });

  it('adds and clears dynamic gatheringSpots in OpenWorld without altering sitesOf order', () => {
    const game = makeWorld('city');
    const beforeSites = sitesOf(game.world).map((s) => s.id);
    const ow = new OpenWorld(game.world);

    // Sunday morning -> Market Day spawns in matching district
    game.world.time = 6 * 1440 + 600;
    stepTownLife(game);
    const g = townLifeOf(game.world).activeGathering!;
    expect(g.kind).toBe('market-day');

    ow.refresh();
    const door = ow.doorOf(g.venueId);
    if (door) ow.chunkAt(door.x, door.z);
    let spot: ReturnType<OpenWorld['gatheringsNear']>[number] | undefined;
    for (const cx of [-2, -1, 0, 1, 2]) {
      for (const cy of [-2, -1, 0, 1, 2]) {
        const match = ow.chunk(cx, cy).gatheringSpots?.find((s) => s.kind === 'market-day');
        if (match) spot = match;
      }
    }
    expect(spot).toBeTruthy();
    expect(ow.gatheringsNear(spot!.x, spot!.z, 5).length).toBe(1);
    expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);

    // Monday morning -> gathering clears automatically on refresh
    game.world.time = 7 * 1440 + 600;
    stepTownLife(game);
    expect(townLifeOf(game.world).activeGathering).toBeNull();
    ow.refresh();
    expect(ow.gatheringsNear(spot!.x, spot!.z, 5).length).toBe(0);
    expect(sitesOf(game.world).map((s) => s.id)).toEqual(beforeSites);
  });

  it('reflects fire, storm, gathering, and calm daytime gardening in Residents.syncStreet', () => {
    const game = makeWorld('aldermere');
    const park = Object.values(game.world.places).find((p) => p.public && p.tags.includes('park')) ?? game.place(game.player.location);
    const npcs = Object.values(game.world.characters)
      .filter((c) => !c.isPlayer)
      .slice(0, 4);
    for (const n of npcs) game.emit('move', { who: n.id, to: park.id });

    const ow = new OpenWorld(game.world);
    const door = ow.doorOf(park.id) ?? { x: 0, z: 0 };
    const openAir = { x: door.x, z: door.z };
    const residents = new Residents(game);

    // Calm daytime -> at least one gardener on a park/farm green
    game.world.time = 600;
    game.world.flags.weather = { id: 'sunny', label: 'Sunny', storm: false } as never;
    residents.syncStreet(park.id, `ext:${park.id}`, openAir, ow, openAir);
    expect(residents.list().length).toBeGreaterThanOrEqual(1);
    expect(residents.list().some((a) => a.motion === 'gardening' && a.doing === 'tending herbs & flowers')).toBe(true);

    // Active Sunday Market Day -> attendees gather near the spawned stall
    game.world.time = 6 * 1440 + 600;
    stepTownLife(game);
    const g = townLifeOf(game.world).activeGathering!;
    ow.refresh();
    const gDoor = ow.doorOf(g.venueId) ?? openAir;
    const gSpot = ow.gatheringsNear(gDoor.x, gDoor.z, 28)[0];
    for (const att of g.attendees) game.emit('move', { who: att, to: g.venueId });
    residents.syncStreet(g.venueId, `ext:${g.venueId}`, gDoor, ow, gDoor);
    residents.step(1, true);
    const browsing = residents.list().filter((a) => a.doing === 'browsing Market Day stalls');
    expect(browsing.length).toBeGreaterThanOrEqual(1);
    if (gSpot) {
      expect(browsing.every((a) => Math.hypot(a.x - gSpot.x, a.z - gSpot.z) < 6)).toBe(true);
    }

    // Storm -> residents shelter
    game.world.flags.weather = { id: 'storm', label: 'Storm', storm: true } as never;
    game.emit('core-life.town-life', { state: { activeGathering: null, chatter: [], lastStepAt: game.world.time } });
    residents.syncStreet(park.id, `ext:${park.id}`, openAir, ow, openAir);
    expect(residents.list().some((a) => a.doing === 'sheltering from the storm')).toBe(true);

    // Active fire on open-air place -> residents react nervously
    game.world.flags.buildingIncidents = { [park.id]: { fire: 2 } } as never;
    residents.syncStreet(park.id, `ext:${park.id}`, openAir, ow, openAir);
    expect(residents.list().some((a) => a.doing === 'watching the fire nervously')).toBe(true);

    // Active fire on a non-open-air building (oldtown.cafe in city) -> residents gather outside door
    const cityGame = makeWorld('city');
    const cafeId = 'oldtown.cafe';
    const cafeOw = new OpenWorld(cityGame.world);
    const cafeDoor = cafeOw.doorOf(cafeId)!;
    expect(cafeDoor).toBeTruthy();
    const cafeNpcs = Object.values(cityGame.world.characters)
      .filter((c) => !c.isPlayer)
      .slice(0, 2);
    for (const n of cafeNpcs) cityGame.emit('move', { who: n.id, to: cafeId });
    cityGame.world.flags.buildingIncidents = {
      [cafeId]: { placeId: cafeId, name: 'Bean & Bloom', district: 'oldtown', fire: 4, startedAt: cityGame.world.time, cause: 'electrical' },
    } as never;
    const cafeResidents = new Residents(cityGame);
    cafeResidents.syncStreet(cafeId, `ext:${cafeId}`, cafeDoor, cafeOw, null);
    expect(cafeResidents.list().some((a) => a.doing === 'watching the fire nervously')).toBe(true);
  });
});
