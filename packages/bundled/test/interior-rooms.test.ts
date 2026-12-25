import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  assetStore,
  buildAssetCatalog,
  buildTownMapLayout,
  chunkMapSubjectKey,
  currentRoomOf,
  currentSpotOf,
  enterRoom,
  enterSpot,
  entrySpotOfRoom,
  exportUnifiedArtPack,
  floorplanOfPlace,
  floorplanPath,
  furnitureInPlace,
  importUnifiedArtPack,
  indoorPainting,
  interiorMapSubjectKey,
  modsForSetting,
  moveFurnitureToRoom,
  npcLocationOf,
  npcRoomId,
  packToMod,
  packUpFurniture,
  placeFurnitureInRoom,
  renderExteriorTownSvg,
  renderInteriorFloorplanSvg,
  renderWorldChunkSvg,
  resolveChunkMapAsset,
  resolveInteriorMapAsset,
  resolveRoomAsset,
  resolveTownMapAsset,
  roomIdForOption,
  roomSubjectKey,
  roomsOfPlace,
  saveCustomAsset,
  spotIdForOption,
  spotsOfRoom,
  townMapSubjectKey,
  walkToNpc,
  worldMapChunkDb,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 61) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Avery', pronouns: 'they', age: 25 } });

describe('Interior Rooms & Generated Room Assets', () => {
  it('provides default interior rooms for homes and public indoor venues while keeping parks exterior', () => {
    const g = start(201);
    const home = g.place(g.player.homeId!);
    const homeRooms = roomsOfPlace(home);
    expect(homeRooms.map((r) => r.id)).toEqual(['living', 'kitchen', 'bedroom', 'bathroom']);

    const cafe = Object.values(g.world.places).find((p) => p.kind === 'cafe')!;
    expect(roomsOfPlace(cafe).map((r) => r.id)).toEqual(['counter', 'lounge', 'patio']);

    const park = Object.values(g.world.places).find((p) => p.kind === 'park')!;
    expect(roomsOfPlace(park)).toEqual([]);
  });

  it('switches rooms instantaneously, auto-steps on home actions, resets on move, and replays deterministically', () => {
    const g = start(202);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });
    expect(currentRoomOf(g, homeId)?.id).toBe('living');

    const before = g.world.time;
    expect(enterRoom(g, homeId, 'kitchen')).toBe(true);
    expect(currentRoomOf(g, homeId)?.id).toBe('kitchen');
    expect(g.world.time).toBe(before);

    // Performing shower automatically steps into Bathroom
    g.setStats('player', { 'need.hygiene': 40 });
    const showerOpt = g.options().find((o) => o.actionId === 'core-life.shower' && o.enabled)!;
    g.perform(showerOpt.key);
    expect(currentRoomOf(g, homeId)?.id).toBe('bathroom');

    // Moving away and returning starts back at the entry room (Living Room)
    const cafe = Object.values(g.world.places).find((p) => p.kind === 'cafe')!;
    g.emit('move', { who: 'player', to: cafe.id });
    expect(currentRoomOf(g, cafe.id)?.id).toBe('counter');
    g.emit('move', { who: 'player', to: homeId });
    expect(currentRoomOf(g, homeId)?.id).toBe('living');

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('enumerates interior room assets in buildAssetCatalog with bespoke procedural SVGs and custom raster overrides', async () => {
    const g = start(203);
    const homeId = g.player.homeId!;
    const catalog = buildAssetCatalog(g);
    const roomEntries = catalog.filter((e) => e.kind === 'room');
    expect(roomEntries.length).toBeGreaterThanOrEqual(20);

    const kitchenEntry = roomEntries.find((e) => e.key === roomSubjectKey(homeId, 'kitchen'));
    expect(kitchenEntry).toBeDefined();
    expect(kitchenEntry!.request.prompt).toMatch(/Kitchen/i);

    // Procedural SVG paintings are distinct across room motifs
    const kitchenSvg = indoorPainting('kitchen', 'day', 'clear');
    const bedroomSvg = indoorPainting('bedroom', 'night', 'clear');
    const bathSvg = indoorPainting('bathroom', 'day', 'clear');
    expect(kitchenSvg.startsWith('data:image/svg+xml,')).toBe(true);
    expect(kitchenSvg).not.toBe(bedroomSvg);
    expect(bedroomSvg).not.toBe(bathSvg);

    // Generated / custom raster asset overrides the procedural SVG cleanly
    const kitchenRoom = roomsOfPlace(g.place(homeId)).find((r) => r.id === 'kitchen')!;
    expect(resolveRoomAsset(homeId, kitchenRoom).generated).toBe(false);
    const fakeDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X3kAAAAASUVORK5CYII=';
    await saveCustomAsset(roomSubjectKey(homeId, 'kitchen'), fakeDataUrl);
    expect(resolveRoomAsset(homeId, kitchenRoom)).toEqual({
      url: fakeDataUrl,
      generated: true,
      key: roomSubjectKey(homeId, 'kitchen'),
    });
    assetStore.forget([roomSubjectKey(homeId, 'kitchen')]);
  });

  it('parses bespoke interior rooms from Pack v2 JSON places', () => {
    const built = packToMod({
      format: 'lifesim-pack',
      id: 'tea-house-pack',
      name: 'Tea House Pack',
      version: '0.1.0',
      places: [
        {
          id: 'tea-house-pack.tea-house',
          name: 'Lantern Tea House',
          district: 'oldtown',
          kind: 'cafe',
          viewpoint: 'interior',
          public: true,
          tags: ['cafe', 'social'],
          description: 'A calm timber tea house.',
          rooms: [
            { id: 'tatami', name: 'Tatami Tea Room', kind: 'lounge', description: 'Low oak tables and warm paper lanterns.' },
            { id: 'garden', name: 'Moss Courtyard', kind: 'patio', description: 'Stone basin and bamboo wind chimes.' },
          ],
        },
      ],
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const loaded = loadMods([...BUNDLED_MODS, built.mod], [...OFFLINE_MODS, built.mod.id]);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 14, player: { name: 'Avery', pronouns: 'they', age: 25 } });
    const teaHouse = g.place('tea-house-pack.tea-house');
    expect(roomsOfPlace(teaHouse).map((r) => r.name)).toEqual(['Tatami Tea Room', 'Moss Courtyard']);
  });

  it('builds proportional 2D floorplans, classifies actions per room, and places NPCs on the floorplan', () => {
    const g = start(204);
    const home = g.place(g.player.homeId!);
    const cafe = Object.values(g.world.places).find((p) => p.kind === 'cafe')!;
    const market = Object.values(g.world.places).find((p) => p.tags.includes('shop:groceries'))!;
    const park = Object.values(g.world.places).find((p) => p.kind === 'park')!;

    expect(floorplanOfPlace(park)).toBeNull();

    for (const pl of [market, cafe, home]) {
      const fp = floorplanOfPlace(pl)!;
      expect(fp).not.toBeNull();
      expect(fp.rooms.length).toBe(roomsOfPlace(pl).length);
      expect(fp.rooms.some((r) => r.doors.length > 0)).toBe(true);
      // Verify no two room bounding boxes overlap
      for (let i = 0; i < fp.rooms.length; i++) {
        const a = fp.rooms[i]!;
        expect(a.w).toBeGreaterThan(30);
        expect(a.h).toBeGreaterThan(30);
        for (let j = i + 1; j < fp.rooms.length; j++) {
          const b = fp.rooms[j]!;
          const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
          const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
          expect(overlapX && overlapY).toBe(false);
        }
      }
    }

    // Action-to-room classification for home
    expect(roomIdForOption(home, { actionId: 'core-life.cook', category: 'Needs', label: 'Cook a meal' })).toBe('kitchen');
    expect(roomIdForOption(home, { actionId: 'core-life.shower', category: 'Needs', label: 'Take a shower' })).toBe('bathroom');
    expect(roomIdForOption(home, { actionId: 'core-life.sleep', category: 'Needs', label: 'Sleep until rested' })).toBe('bedroom');
    expect(roomIdForOption(home, { actionId: 'core-life.tv', category: 'Leisure', label: 'Watch TV' })).toBe('living');
    expect(roomIdForOption(home, { actionId: 'core-life.wait', category: 'Time', label: 'Wait a little' })).toBeNull();
    expect(roomIdForOption(home, { actionId: 'phone.messages', category: 'Phone', label: 'Check phone' })).toBeNull();

    // Action-to-room classification for cafe & market
    expect(roomIdForOption(cafe, { actionId: 'core-life.buy', category: 'Order', label: 'Order coffee' })).toBe('counter');
    expect(roomIdForOption(market, { actionId: 'core-life.buy', category: 'Shop', label: 'Buy pasta' })).toBe('aisles');

    // NPC placement on floorplan avoids private home bathroom/bedroom and puts busy staff at counter
    const busyCafeRoom = npcRoomId(cafe, 'npc.barista', true);
    expect(busyCafeRoom).toBe('counter');
    const guestHomeRoom = npcRoomId(home, 'npc.friend', false);
    expect(['living', 'kitchen']).toContain(guestHomeRoom);
  });

  it('supports named room spots, doorway-to-doorway floorplan paths, spot-level actions, and living NPC spot roaming', () => {
    const g = start(205);
    const cafe = Object.values(g.world.places).find((p) => p.kind === 'cafe')!;
    const home = g.place(g.player.homeId!);
    g.emit('move', { who: 'player', to: cafe.id });
    g.advance(15);

    // Curated spots exist per room kind with valid coordinates & postures
    const kitchenRoom = roomsOfPlace(home).find((r) => r.id === 'kitchen')!;
    const kitchenSpots = spotsOfRoom(kitchenRoom);
    expect(kitchenSpots.map((s) => s.id)).toEqual(['stove', 'sink', 'fridge', 'table']);
    expect(kitchenSpots.find((s) => s.id === 'table')?.posture).toBe('sit');

    // Action-to-spot classification inside Kitchen and Bathroom
    expect(spotIdForOption(home, 'kitchen', { actionId: 'core-life.cook', category: 'Needs', label: 'Cook a meal' })).toBe('stove');
    expect(spotIdForOption(home, 'kitchen', { actionId: 'core-life.wash-dishes', category: 'Needs', label: 'Wash dishes' })).toBe('sink');
    expect(spotIdForOption(home, 'kitchen', { actionId: 'core-life.eat', category: 'Needs', label: 'Eat instant noodles' })).toBe('table');
    expect(spotIdForOption(home, 'bathroom', { actionId: 'core-life.shower', category: 'Needs', label: 'Take a shower' })).toBe('shower');
    expect(spotIdForOption(home, 'bathroom', { actionId: 'core-life.groom', category: 'Needs', label: 'Get ready' })).toBe('vanity');

    // Doorway-to-doorway BFS path from Kitchen -> Bathroom passes through Living Room and Bedroom doors
    const homeFp = floorplanOfPlace(home)!;
    const path = floorplanPath(homeFp, 'kitchen', 'stove', 'bathroom', 'shower');
    expect(path.length).toBe(5); // start + 3 doorways (kitchen<->living, living<->bedroom, bedroom<->bathroom) + end

    // Living NPC spots at Bean & Bloom + walkToNpc walks to the customer counter or shared guest spot
    const presentNpcs = g.presentAt(cafe.id, g.player.id);
    expect(presentNpcs.length).toBeGreaterThan(0);
    const firstNpc = presentNpcs[0]!;
    const npcLoc = npcLocationOf(g, cafe, firstNpc.id)!;
    expect(npcLoc).toBeDefined();
    expect(walkToNpc(g, firstNpc.id)).toBe(true);
    expect(currentRoomOf(g, cafe.id)?.id).toBe(npcLoc.roomId);
    if (npcLoc.spot.tags?.includes('work')) {
      expect(currentSpotOf(g, cafe.id)?.tags?.includes('work')).toBeFalsy();
    }

    // Switching spots explicitly updates currentSpotOf at 0 game-minutes and replays deterministically
    g.emit('move', { who: 'player', to: home.id });
    const tBefore = g.world.time;
    expect(enterSpot(g, home.id, 'kitchen', 'table')).toBe(true);
    expect(currentRoomOf(g, home.id)?.id).toBe('kitchen');
    expect(currentSpotOf(g, home.id)?.id).toBe('table');
    expect(g.world.time).toBe(tBefore);

    // Advancing time in cafe triggers deterministic NPC spot roaming & stays 100% replay-safe
    g.emit('move', { who: 'player', to: cafe.id });
    g.advance(90);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('supports room-mapped furniture placement/rearranging/packing and spot-native life actions with furniture synergy', () => {
    const g = start(206);
    const homeId = g.player.homeId!;
    const cafe = Object.values(g.world.places).find((p) => p.kind === 'cafe')!;

    // People-watch works at public cafes
    g.emit('move', { who: 'player', to: cafe.id });
    const pw = g.options().find((o) => o.actionId === 'core-life.people-watch' && o.enabled);
    expect(pw).toBeDefined();
    g.perform(pw!.key);

    // Move home -> give furniture items -> place into specific rooms, move between rooms, and pack up
    g.emit('move', { who: 'player', to: homeId });
    g.give('player', 'sofa', 1);
    g.give('player', 'study-desk', 1);
    g.give('player', 'houseplant', 1);

    // Desk focus only unlocks once a desk is placed
    expect(g.options().some((o) => o.actionId === 'core-life.desk-focus')).toBe(false);

    expect(placeFurnitureInRoom(g, 'player', homeId, 'sofa', 'living').ok).toBe(true);
    expect(placeFurnitureInRoom(g, 'player', homeId, 'study-desk', 'bedroom').ok).toBe(true);
    expect(placeFurnitureInRoom(g, 'player', homeId, 'houseplant', 'living').ok).toBe(true);

    const placed = furnitureInPlace(g, homeId);
    expect(placed.map((p) => `${p.id}@${p.roomId}`)).toEqual(['sofa@living', 'study-desk@bedroom', 'houseplant@living']);

    // Move houseplant to kitchen & verify room update
    expect(moveFurnitureToRoom(g, homeId, 'houseplant', 'kitchen').ok).toBe(true);
    expect(furnitureInPlace(g, homeId).find((p) => p.id === 'houseplant')?.roomId).toBe('kitchen');

    // Unwind on the couch + Freshen up at the sink + Practice at your desk all work & replay cleanly
    g.setStats('player', { 'need.hygiene': 50, 'need.fun': 50, 'need.energy': 70 });
    const unwind = g.options().find((o) => o.actionId === 'core-life.unwind' && o.enabled)!;
    expect(unwind.note).toMatch(/Boosted by your furniture/i);
    g.perform(unwind.key);

    const freshen = g.options().find((o) => o.actionId === 'core-life.freshen-up' && o.enabled)!;
    g.perform(freshen.key);
    expect(currentRoomOf(g, homeId)?.id).toBe('bathroom');
    expect(currentSpotOf(g, homeId)?.id).toBe('vanity');

    const deskFocus = g.options().find((o) => o.actionId === 'core-life.desk-focus' && o.enabled)!;
    expect(deskFocus.note).toMatch(/Desk bonus/i);
    g.perform(deskFocus.key);

    // Pack up houseplant into Home Stash
    expect(packUpFurniture(g, homeId, 'houseplant').ok).toBe(true);
    expect(furnitureInPlace(g, homeId).some((p) => p.id === 'houseplant')).toBe(false);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('passes full location audit across Linden City & Harrow Bay: natural standing arrival, matching room fixtures, illustrated SVG maps, and AI map packs', async () => {
    const townContent = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', OFFLINE_MODS)).content;
    for (const [settingContent, scenarioId, expectedBiome] of [
      [content, 'city.new-in-town', 'river-city'],
      [townContent, 'town.cottage', 'harbour-town'],
    ] as const) {
      const g = Game.create(settingContent, scenarioId, { seed: 309, player: { name: 'Avery', pronouns: 'they', age: 25 } });
      const townLay = buildTownMapLayout(g.world, g.player.location);
      expect(townLay.biome).toBe(expectedBiome);
      // Zero hidden ghost places (e.g. "Homes in riverside") appear on the interactive town map
      expect(townLay.pins.some((p) => p.place.hidden && p.place.id !== g.player.homeId)).toBe(false);
      expect(townLay.pins.some((p) => /Homes in /i.test(p.place.name))).toBe(false);

      const townSvg = renderExteriorTownSvg(townLay);
      const townStructureSvg = renderExteriorTownSvg(townLay, { structureOnly: true });
      expect(townSvg.startsWith('<svg ')).toBe(true);
      expect(townStructureSvg).not.toContain('>N<');
      expect(resolveTownMapAsset(g).generated).toBe(false);

      // Every visitable indoor place starts standing at a non-work entry spot and has accurate room kinds + non-overlapping floorplan
      const visitable = Object.values(g.world.places).filter((p) => !p.hidden || p.id === g.player.homeId);
      for (const pl of visitable) {
        const rooms = roomsOfPlace(pl);
        if (pl.kind === 'park' || pl.kind === 'quay' || pl.kind === 'yard' || pl.kind === 'range') {
          expect(rooms).toEqual([]);
          continue;
        }
        expect(rooms.length).toBeGreaterThanOrEqual(2);

        // Audit specific room-kind consistency fixes
        if (pl.kind === 'laundrette') expect(rooms.every((r) => r.kind === 'laundry')).toBe(true);
        if (pl.kind === 'clothes-shop') expect(rooms.some((r) => r.kind === 'bedroom')).toBe(false);
        if (pl.kind === 'furniture-shop') expect(rooms.some((r) => r.kind === 'kitchen')).toBe(false);
        if (pl.kind === 'clinic' || pl.kind === 'hospital') {
          expect(rooms.some((r) => r.kind === 'study')).toBe(false);
          expect(rooms.some((r) => r.kind === 'clinic-exam')).toBe(true);
        }
        if (pl.kind === 'warehouse') expect(rooms.every((r) => r.kind === 'warehouse')).toBe(true);
        if (pl.kind === 'pub') expect(rooms.some((r) => r.kind === 'study')).toBe(false);
        if (pl.kind === 'gym') expect(rooms.find((r) => r.id === 'cardio')?.kind).toBe('cardio');
        if (pl.kind === 'market') expect(rooms[0]?.kind).toBe('market');

        // Arrival check: moving from elsewhere lands at a standing entrance spot, never a work counter or seated spot
        g.emit('move', { who: 'player', to: pl.id });
        const arrivedRoom = currentRoomOf(g, pl.id);
        const arrivedSpot = currentSpotOf(g, pl.id);
        expect(arrivedRoom?.id).toBe(rooms[0]!.id);
        expect(arrivedSpot?.id).toBe(entrySpotOfRoom(rooms[0]!)?.id);
        expect(arrivedSpot?.posture).toBe('stand');
        expect(arrivedSpot?.tags?.includes('work')).toBeFalsy();

        const fp = floorplanOfPlace(pl)!;
        expect(fp.entrance.roomId).toBe(rooms[0]!.id);
        expect(renderInteriorFloorplanSvg(pl, fp).startsWith('<svg ')).toBe(true);
        expect(resolveInteriorMapAsset(pl, fp).generated).toBe(false);
      }

      // Catalog registers Town Map & Interior Floorplan assets and art-pack export/import preserves them
      const catalog = buildAssetCatalog(g);
      const mapEntries = catalog.filter((e) => e.kind === 'map');
      expect(mapEntries.some((e) => e.key === townMapSubjectKey(townLay.worldId))).toBe(true);
      const homeKey = interiorMapSubjectKey(g.player.homeId!);
      expect(mapEntries.some((e) => e.key === homeKey)).toBe(true);

      const fakePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X3kAAAAASUVORK5CYII=';
      await saveCustomAsset(homeKey, fakePng);
      expect(resolveInteriorMapAsset(g.place(g.player.homeId!), floorplanOfPlace(g.place(g.player.homeId!))!).generated).toBe(true);
      const pack = await exportUnifiedArtPack(g);
      expect(pack.assets?.[homeKey]).toBe(fakePng);
      assetStore.forget([homeKey]);
      const imp = await importUnifiedArtPack(g, pack);
      expect(imp.assetsAdded).toBeGreaterThanOrEqual(1);
      expect(assetStore.get(homeKey)).toBe(fakePng);
      assetStore.forget([homeKey]);

      // Chunked infinite-world map DB: curated city chunks + deterministic outer frontier chunks + per-chunk AI catalog
      const curated = worldMapChunkDb.curatedChunks(g.world);
      expect(curated.length).toBe(scenarioId === 'city.new-in-town' ? 5 : 4);
      for (const ch of curated) {
        expect(ch.plots.some((p) => /Homes in /i.test(p.name))).toBe(false);
        expect(renderWorldChunkSvg(ch).startsWith('<svg ')).toBe(true);
        expect(renderWorldChunkSvg(ch, { structureOnly: true })).not.toContain('font-size');
        expect(resolveChunkMapAsset(ch).generated).toBe(false);
        const cKey = chunkMapSubjectKey(ch.worldId, ch.cx, ch.cy);
        expect(mapEntries.some((e) => e.key === cKey)).toBe(true);
      }
      const frontierA = worldMapChunkDb.getChunk(g.world, -3, 4);
      const frontierB = worldMapChunkDb.getChunk(g.world, -3, 4);
      expect(frontierA).toEqual(frontierB);
      expect(frontierA.curated).toBe(false);
      expect(renderWorldChunkSvg(frontierA).startsWith('<svg ')).toBe(true);
      const queried = worldMapChunkDb.queryViewport(g.world, -600, -600, 1100, 700);
      expect(queried.length).toBeGreaterThanOrEqual(curated.length);
    }
  });
});
