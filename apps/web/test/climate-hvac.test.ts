import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  enterRoom,
  frameId,
  HOUSE_PARTS,
  lightFire,
  modsForSetting,
  roomsOfPlace,
  setWorldPosition,
  toggleSpaceHeater,
  toggleWindowAc,
  worldMapChunkDb,
  type House,
} from '@lifesim/bundled';
import { furnishHouse } from '../src/lib/world/house-furnish';
import { frameParts } from '../src/lib/world/house-parts';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { chimneyMovers } from '../src/lib/world/station-movers';
import { WorldController } from '../src/lib/world/world-controller';

const setting = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };

const start = (name: string | undefined, scenario: string, season = 'winter', seed = 11) => {
  const g = Game.create(setting(name), scenario, {
    seed,
    player,
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'world.season-days': '0',
      'world.first-season': season,
      'world.weather': 'clear',
    },
  });
  g.advance(30);
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};

describe('chimneys, smoke, fireplaces, woodstoves, heating & HVAC in the world', () => {
  it('adds chimneys & exterior AC condensers to city buildings and emits drifting winter smoke puffs', () => {
    const { g, open } = start(undefined, 'city.new-in-town', 'winter');
    const { cx, cy } = worldMapChunkDb.layout(g.world).cities.get('oldtown')!;
    const c = open.chunk(cx, cy);
    expect((c.chimneys ?? []).length).toBeGreaterThan(0);
    const ch = c.chimneys![0]!;
    const puffs = chimneyMovers(g.world, open, ch.x, ch.z, 3.5);
    expect(puffs.length).toBeGreaterThan(0);
    expect(puffs[0]!.model).toBe('puff:smoke');
    // It knows its chimney, and is thinner the higher it is.
    const { from } = puffs[0]!;
    expect(c.chimneys!.some((q) => q.x === from!.x && q.z === from!.z)).toBe(true);
    const mine = puffs.filter((p) => p.from!.x === from!.x && p.from!.z === from!.z).sort((a, b) => a.y - b.y);
    expect(mine.length).toBeGreaterThan(3);
    expect(mine.at(-1)!.roll!.fade).toBeLessThan(mine[1]!.roll!.fade!);
    // Exterior brick chimney + side-mounted AC condenser parts exist inside raised buildings.
    const buildings = c.objects.filter((o) => o.kind === 'building');
    expect(buildings.some((b) => b.parts.some((p) => p.c === '#b8684f'))).toBe(true);
    expect(buildings.some((b) => b.parts.some((p) => p.c === '#c8ced2'))).toBe(true);
  });

  it('places indoor fireplace, radiator, air duct, thermostat, window AC, and space heater inside modern living rooms', () => {
    const { g } = start(undefined, 'city.new-in-town', 'winter');
    const homeId = g.player.homeId!;
    const home = g.world.places[homeId]!;
    const living = roomsOfPlace(home).find((r) => r.kind === 'living')!;
    g.emit('move', { who: g.player.id, to: homeId });
    enterRoom(g, homeId, living.id);
    const ctrl = new WorldController(g);
    ctrl.goInside(living.id);
    ctrl.syncFromGame(true);

    let props = ctrl.getZone().plan!.props;
    expect(props.some((p) => p.kind === 'fireplace' && p.stationId === 'climate:hearth')).toBe(true);
    expect(props.some((p) => p.kind === 'radiator')).toBe(true);
    expect(props.some((p) => p.kind === 'air-duct')).toBe(true);
    expect(props.some((p) => p.kind === 'thermostat' && p.stationId === 'climate:thermostat')).toBe(true);

    // Lighting the fire switches the hearth prop to fireplace-lit and offers an indoor interactable prompt.
    lightFire(g, homeId, 'firewood');
    toggleWindowAc(g, homeId, true);
    toggleSpaceHeater(g, homeId, true);
    ctrl.syncFromGame(true);
    props = ctrl.getZone().plan!.props;
    const litHearth = props.find((p) => p.kind === 'fireplace-lit')!;
    expect(litHearth).toBeTruthy();
    expect(props.some((p) => p.kind === 'window-ac')).toBe(true);
    expect(props.some((p) => p.kind === 'space-heater-on')).toBe(true);

    setWorldPosition(g, { place: homeId, room: living.id, x: litHearth.x, z: litHearth.z + 1.0, yaw: 0 });
    ctrl.goTo(litHearth.x, litHearth.z + 1.0);
    expect(interactablesNear(g, ctrl).some((i) => i.target === 'climate.light-fire')).toBe(true);
  });

  it('places env-climate in Farlight, fireplace in Aldermere, and woodstove in Wrenfield', () => {
    const far = start('farlight', 'farlight.marigold', 'winter').g;
    const fHome = far.world.places[far.player.homeId!]!;
    const fRoom = roomsOfPlace(fHome).find((r) => r.kind === 'living' || r.kind === 'bedroom') ?? roomsOfPlace(fHome)[0]!;
    far.emit('move', { who: far.player.id, to: fHome.id });
    enterRoom(far, fHome.id, fRoom.id);
    const fCtrl = new WorldController(far);
    fCtrl.goInside(fRoom.id);
    fCtrl.syncFromGame(true);
    expect(fCtrl.getZone().plan!.props.some((p) => p.kind === 'env-climate' && p.stationId === 'climate:thermostat')).toBe(true);

    const med = start('aldermere', 'aldermere.cottage', 'winter').g;
    const mHome = med.world.places[med.player.homeId!]!;
    const mRoom = roomsOfPlace(mHome).find((r) => r.kind === 'living' || r.kind === 'hall' || r.kind === 'kitchen') ?? roomsOfPlace(mHome)[0]!;
    med.emit('move', { who: med.player.id, to: mHome.id });
    enterRoom(med, mHome.id, mRoom.id);
    const mCtrl = new WorldController(med);
    mCtrl.goInside(mRoom.id);
    mCtrl.syncFromGame(true);
    expect(mCtrl.getZone().plan!.props.some((p) => p.kind === 'fireplace')).toBe(true);

    const ruin = start('wrenfield', 'wrenfield.the-row', 'winter').g;
    const rHome = ruin.world.places[ruin.player.homeId!]!;
    const rRoom = roomsOfPlace(rHome).find((r) => r.kind === 'living') ?? roomsOfPlace(rHome)[0]!;
    ruin.emit('move', { who: ruin.player.id, to: rHome.id });
    enterRoom(ruin, rHome.id, rRoom.id);
    const rCtrl = new WorldController(ruin);
    rCtrl.goInside(rRoom.id);
    rCtrl.syncFromGame(true);
    expect(rCtrl.getZone().plan!.props.some((p) => p.kind === 'woodstove')).toBe(true);
  });

  it('builds terracotta pots on brick chimneys, metal stovepipe flues, and indoor hearths/radiators/thermostats for modular houses', () => {
    const { g } = start(undefined, 'city.new-in-town', 'winter');
    const partsById = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
    const frame: Record<string, House['frame'][string]> = {};
    const add = (p: House['frame'][string]) => (frame[frameId(p)] = p);
    for (let x = 0; x < 3; x++) {
      for (let z = 0; z < 3; z++) {
        add({ kind: 'footing', level: 0, x, z, part: 'footing.concrete' });
        add({ kind: 'floor', level: 0, x, z, part: 'floor.wood' });
        add({ kind: 'roof', level: 1, x, z, part: 'roof.shingle' });
      }
    }
    for (let x = 0; x < 3; x++) {
      add({ kind: 'wall', level: 0, x, z: 0, axis: 'x', part: 'wall.brick' });
      add({ kind: 'wall', level: 0, x, z: 3, axis: 'x', part: 'wall.brick', ...(x === 1 ? { opening: 'door' as const } : {}) });
    }
    for (let z = 0; z < 3; z++) {
      add({ kind: 'wall', level: 0, x: 0, z, axis: 'z', part: 'wall.brick' });
      add({ kind: 'wall', level: 0, x: 3, z, axis: 'z', part: 'wall.brick' });
    }

    const brickLook = {
      part: (id?: string) => partsById.get(id ?? ''),
      fittings: { chimney: { part: 'chimney.brick', done: true }, wiring: { part: 'wiring.copper', done: true } },
      fall: 0,
      windows: 'glass' as const,
      light: null,
      seed: 1,
    };
    const brickFrame = frameParts(frame, {}, brickLook);
    expect(brickFrame.some((p) => p.s === 'cyl' && p.c === '#b8684f')).toBe(true);

    const flueLook = { ...brickLook, fittings: { chimney: { part: 'chimney.flue', done: true } } };
    const flueFrame = frameParts(frame, {}, flueLook);
    expect(flueFrame.some((p) => p.s === 'cyl' && p.c === '#3b4248')).toBe(true);

    const uses: NonNullable<House['uses']> = {};
    for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) uses[`0:${x}:${z}`] = 'living';
    const house: House = {
      id: 'climate-test',
      name: 'Warm Cottage',
      district: 'oldtown',
      own: g.player.id,
      at: { x: 40, z: 40 },
      uses,
      frame,
      draft: {},
      fittings: brickLook.fittings,
      stock: {},
      worn: {},
      at0: 0,
      into: 0,
    };
    const furnished = furnishHouse(g.world, house, brickLook, 0);
    // Fireplace brick (#9e5844), radiator enamel (#f2f5f7), and thermostat cyan display (#82d4c8).
    expect(furnished.parts.some((p) => p.c === '#9e5844')).toBe(true);
    expect(furnished.parts.some((p) => p.c === '#f2f5f7')).toBe(true);
    expect(furnished.parts.some((p) => p.c === '#82d4c8')).toBe(true);
  });
});
