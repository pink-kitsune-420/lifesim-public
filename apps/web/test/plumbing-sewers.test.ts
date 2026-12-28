import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  blockLateral,
  BUNDLED_MODS,
  clearLateral,
  DEFAULT_MODS,
  discoverPlace,
  enterRoom,
  frameId,
  HOUSE_PARTS,
  modsForSetting,
  parseLateralTag,
  roomsOfPlace,
  sewerId,
  setWorldPosition,
  waterNetsOf,
  streetsOver,
  worldMapChunkDb,
  type House,
} from '@lifesim/bundled';
import { furnishHouse } from '../src/lib/world/house-furnish';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildInteriorZone, WorldController } from '../src/lib/world/world-controller';

const setting = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const CITY = setting();
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };
const OPTIONS = {
  'power.cuts': 'never',
  'water.trouble': 'never',
  'gas.cuts': 'never',
  'world.season-days': '0',
  'world.first-season': 'summer',
  'world.weather': 'clear',
};
const start = (content = CITY, scenario = 'city.new-in-town', seed = 11) => {
  const g = Game.create(content, scenario, { seed, player, options: OPTIONS });
  g.advance(30);
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};
const tile = (g: Game, open: OpenWorld, district: string) => {
  const { cx, cy } = worldMapChunkDb.layout(g.world).cities.get(district)!;
  return open.chunk(cx, cy);
};

describe('connected plumbing & street-mapped sewers in the world', () => {
  it('mounts gutters/downpipes & soil stacks on city buildings, maps street manholes, and places stopcock boxes', () => {
    for (const [name, scenario] of [
      [undefined, 'city.new-in-town'],
      ['town', 'town.cottage'],
    ] as const) {
      const { g, open } = start(setting(name), scenario);
      for (const d of waterNetsOf(g.world)[0]!.districts) {
        const c = tile(g, open, d);
        expect(c.doors.filter((q) => q.placeId === sewerId(d)).length, d).toBe(1);
        const manholes = c.under!.manholes;
        expect(manholes.map((m) => m.roomId)).toEqual(expect.arrayContaining(['shaft', 'tunnel', 'north-street', 'south-street', 'cross-main']));
        for (const m of manholes) expect(c.wayAt(m.x, m.z), `${d}:${m.roomId}`).toBe('road');
        const namedBuildings = c.objects.filter((o) => o.kind === 'building' && o.placeId && o.h >= 3);
        if (namedBuildings.length > 0) {
          expect(c.under!.plumbing.length, d).toBeGreaterThan(0);
          const namedB = namedBuildings[0]!;
          expect(namedB.parts.length, `${d}:${namedB.placeId}`).toBeGreaterThan(15);
        }
        const stopcocks = c.objects.filter((o) => o.kind === 'water-stopcock');
        expect(stopcocks.length, d).toBe(c.under!.plumbing.length);
      }
    }
  });

  it('drops into the matching tunnel under a manhole and emerges on the real street above each tunnel room', () => {
    const { g, open } = start();
    const d = 'oldtown';
    const c = tile(g, open, d);
    const north = c.under!.manholes.find((m) => m.roomId === 'north-street')!;
    const south = c.under!.manholes.find((m) => m.roomId === 'south-street')!;
    expect(Math.hypot(north.x - south.x, north.z - south.z)).toBeGreaterThan(40);

    const { northName, southName } = streetsOver(worldMapChunkDb.curatedChunks(g.world).find((k) => k.districtId === d)!);
    expect(northName).not.toBe(southName);

    // Standing beside the northern street's manhole offers the street-specific prompt.
    g.emit('move', { who: g.player.id, to: 'oldtown.cafe' });
    setWorldPosition(g, { place: 'oldtown.cafe', room: null, x: north.x, z: north.z + 0.8, yaw: 0 });
    const ctrl = new WorldController(g);
    const prompt = interactablesNear(g, ctrl).find((i) => i.kind === 'manhole' && i.manhole?.roomId === 'north-street');
    expect(prompt?.label).toBe(`${northName} sewer manhole`);

    // Enter sewer directly at north-street, walk/switch to south-street, climb out onto the southern street
    const sewer = discoverPlace(g, worldMapChunkDb.wildPlace(g.world, sewerId(d))!)!;
    g.emit('move', { who: g.player.id, to: sewer.id });
    enterRoom(g, sewer.id, 'south-street');
    ctrl.goInside('south-street');
    expect(ctrl.getZone().room.id).toBe('south-street');
    expect(ctrl.getZone().portals.some((p) => p.kind === 'exit' && p.label.includes(southName))).toBe(true);

    expect(ctrl.stepOutside()).toBe(true);
    expect(Math.hypot(ctrl.getPlayer().x - south.x, ctrl.getPlayer().z - south.z)).toBeLessThan(2.5);
    expect(Math.hypot(ctrl.getPlayer().x - north.x, ctrl.getPlayer().z - north.z)).toBeGreaterThan(35);
  });

  it('connects building laterals into the tunnel, shows blocked laterals & indoor drain backups, and clears cleanly', () => {
    const { g } = start();
    const dist = g.world.places[g.player.homeId!]!.district;
    const homeId = g.player.homeId!;
    const sewer = discoverPlace(g, worldMapChunkDb.wildPlace(g.world, sewerId(dist))!)!;
    const latRoom = sewer.rooms!.find((r) => (r.tags ?? []).some((t) => parseLateralTag(t)?.placeId === homeId))!;
    expect(latRoom).toBeTruthy();

    // Unblocked lateral appears in the tunnel room.
    const cleanPlan = buildInteriorZone(sewer, latRoom).plan!;
    expect(cleanPlan.props.some((p) => p.kind === 'sewer-lateral' && p.stationId === `lateral:${homeId}`)).toBe(true);
    expect(cleanPlan.props.some((p) => p.kind === 'sewer-flow-arrow')).toBe(true);

    // Block this building's lateral: sewer shows sewer-lateral-blocked & walkway prompt; home kitchen/bathroom shows drain-backup.
    blockLateral(g, homeId, 'blocked');
    g.emit('move', { who: g.player.id, to: sewer.id });
    enterRoom(g, sewer.id, latRoom.id);
    const ctrl = new WorldController(g);
    ctrl.syncFromGame(true);
    expect(ctrl.getZone().plan!.props.some((p) => p.kind === 'sewer-lateral-blocked' && p.stationId === `lateral:${homeId}`)).toBe(true);
    const latProp = ctrl.getZone().plan!.props.find((p) => p.kind === 'sewer-lateral-blocked')!;
    ctrl.goTo(latProp.x, latProp.z + 1.0);
    expect(interactablesNear(g, ctrl).some((i) => i.target === 'water.clear-lateral')).toBe(true);

    // Indoor backup appears inside the connected home's kitchen.
    const homePlace = g.world.places[homeId]!;
    const kitchen = roomsOfPlace(homePlace).find((r) => r.kind === 'kitchen' || r.kind === 'bathroom')!;
    g.emit('move', { who: g.player.id, to: homeId });
    enterRoom(g, homeId, kitchen.id);
    ctrl.goInside(kitchen.id);
    ctrl.syncFromGame(true);
    expect(ctrl.getZone().plan!.props.some((p) => p.kind === 'pipe-run')).toBe(true);
    expect(ctrl.getZone().plan!.props.some((p) => p.kind === 'water-boiler')).toBe(true);
    expect(ctrl.getZone().plan!.props.some((p) => p.kind === 'drain-backup')).toBe(true);

    // Clear lateral -> indoor backup disappears cleanly.
    clearLateral(g, homeId);
    ctrl.syncFromGame(true);
    expect(ctrl.getZone().plan!.props.some((p) => p.kind === 'drain-backup')).toBe(false);
  });

  it('wall-mounts supply pipe headers and a combi-boiler inside plumbed modular kitchens/bathrooms', () => {
    const { g } = start();
    const partsById = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
    const frame: Record<string, House['frame'][string]> = {};
    const add = (p: House['frame'][string]) => (frame[frameId(p)] = p);
    for (let x = 0; x < 3; x++) {
      for (let z = 0; z < 2; z++) {
        add({ kind: 'footing', level: 0, x, z, part: 'footing.concrete' });
        add({ kind: 'floor', level: 0, x, z, part: 'floor.wood' });
        add({ kind: 'roof', level: 1, x, z, part: 'roof.shingle' });
      }
    }
    for (let x = 0; x < 3; x++) {
      add({ kind: 'wall', level: 0, x, z: 0, axis: 'x', part: 'wall.brick' });
      add({
        kind: 'wall',
        level: 0,
        x,
        z: 2,
        axis: 'x',
        part: 'wall.brick',
        ...(x === 1 ? { opening: 'door' as const } : {}),
      });
    }
    for (let z = 0; z < 2; z++) {
      add({ kind: 'wall', level: 0, x: 0, z, axis: 'z', part: 'wall.brick' });
      add({ kind: 'wall', level: 0, x: 3, z, axis: 'z', part: 'wall.brick' });
    }
    const house: House = {
      id: 'plumbed-test',
      name: 'Plumbed Cottage',
      district: 'oldtown',
      own: g.player.id,
      at: { x: 40, z: 40 },
      uses: { '0:0:0': 'kitchen', '0:1:0': 'kitchen', '0:2:0': 'kitchen', '0:0:1': 'kitchen', '0:1:1': 'kitchen', '0:2:1': 'kitchen' },
      frame,
      draft: {},
      fittings: { plumbing: { part: 'plumbing.copper', done: true } },
      stock: {},
      worn: {},
      at0: 0,
      into: 0,
    };
    const furnished = furnishHouse(
      g.world,
      house,
      { part: (id) => partsById.get(id ?? ''), fittings: house.fittings, fall: 0, windows: 'glass', light: null, seed: 1 },
      0,
    );
    // Boiler mounts at yOff + 1.26 on north wall (body starts at yOff + 1.42) and pipe-run headers at yOff + 0.96.
    expect(furnished.parts.some((p) => p.c === '#e7ecee' && p.y >= 1.35)).toBe(true);
    expect(furnished.parts.some((p) => p.c === '#3b82b8' && p.y >= 1.0 && p.y <= 1.8)).toBe(true);
    expect(furnished.parts.some((p) => p.c === '#c94e3b' && p.y >= 1.1 && p.y <= 1.9)).toBe(true);
  });
});
