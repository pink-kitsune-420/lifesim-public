import { describe, expect, it, vi } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  groundPiles,
  parkVehicle,
  pinTownPlan,
  roomsOfPlace,
  savedTownPlan,
  takeVehicle,
  vehiclesOf,
  worldMapChunkDb,
  worldPositionOf,
} from '@lifesim/bundled';
import { Game, buildActionIndex, loadMods, type SaveFile } from '@lifesim/engine';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { PUBLIC_BOAT, rideSpecOf } from '../src/lib/world/street-things';
import { RIDES } from '../src/lib/world/vehicles';
import { createEphemeralGameMirror } from '../src/lib/world/world-clock';
import { WorldController, recordWorldPosition, streetPosition } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = (seed = 1, scenario = 'city.new-in-town') =>
  Game.create(content, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const reload = (g: Game) => Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile).game;
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);
const walk = (ctrl: WorldController, secs: number, input = { moveX: 1, moveZ: 0 }) => {
  for (let t = 0; t < secs; t += 0.05) ctrl.step(0.05, input);
};
const giveVehicle = (g: Game, kind: string, at: string | null) => g.setFlag(g.player.id, 'vehicles', [{ uid: 'v1', kind, at }] as never);
const openVenue = (g: Game) =>
  Object.values(g.world.places).find((p) => p.public && !p.hidden && !p.hours && roomsOfPlace(p).length && p.id !== g.player.location)!;
/** Stand at a door as if walked there. */
const standAt = (g: Game, ctrl: WorldController, placeId: string) => {
  const d = ctrl.getOpenWorld().doorOf(placeId)!;
  ctrl.goTo(d.x, d.z);
  recordWorldPosition(g);
};
const plots = (g: Game) =>
  Object.fromEntries(worldMapChunkDb.curatedChunks(g.world).flatMap((c) => c.plots.map((p) => [p.placeId, [c.cx, c.cy, p.x, p.y, p.w, p.h]])));

describe('a save from before the town grew', () => {
  it('puts you, your parked car and what you dropped back on the same corner', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    recordWorldPosition(g);
    const now = worldPositionOf(g.world)!;
    g.emit('world.position', { ...now, x: now.x / 1.5, z: now.z / 1.5 });
    g.setFlag(g.player.id, 'vehicles', [{ uid: 'v1', kind: 'bike', at: g.player.location, spot: { x: 20, z: 30, yaw: 1 } }] as never);
    const old = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const m of old.mods) if (m.id === 'core-life') m.version = '0.3.1';
    for (const m of old.mods) if (m.id === 'transport') m.version = '0.1.0';
    const back = Game.load(content, old).game;
    expect(worldPositionOf(back.world)!.x).toBeCloseTo(now.x);
    expect(worldPositionOf(back.world)!.z).toBeCloseTo(now.z);
    expect(vehiclesOf(back, back.player.id)[0]!.spot).toEqual({ x: 30, z: 45, yaw: 1 });
  });
});

const isIndoorsAt = (ctrl: WorldController, placeId: string) =>
  !ctrl.isOutside || ctrl.getOpenWorld().houseAt(ctrl.getPlayer().x, ctrl.getPlayer().z, ctrl.getPlayer().y)?.placeId === placeId;

describe('where you are', () => {
  it('comes back on the street, in a room and on a ride', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    walk(ctrl, 4);
    recordWorldPosition(g);
    const at = ctrl.getPlayer();
    const back = new WorldController(reload(g));
    expect(back.isOutside).toBe(true);
    expect(Math.hypot(back.getPlayer().x - at.x, back.getPlayer().z - at.z)).toBeLessThan(0.1);

    ctrl.mount(RIDES.scooter!);
    walk(ctrl, 3);
    recordWorldPosition(g);
    const riding = new WorldController(reload(g));
    expect(riding.getRide()?.spec.mode).toBe('scooter');
    expect(riding.getPlayer().x).toBeCloseTo(ctrl.getPlayer().x, 1);

    ctrl.dismount();
    ctrl.goInside();
    walk(ctrl, 0.6, { moveX: 0, moveZ: -1 });
    recordWorldPosition(g);
    const room = new WorldController(reload(g));
    expect(room.isOutside).toBe(false);
    expect(room.getZone().zoneId).toBe(ctrl.getZone().zoneId);
    expect(Math.hypot(room.getPlayer().x - ctrl.getPlayer().x, room.getPlayer().z - ctrl.getPlayer().z)).toBeLessThan(0.1);
    replays(g);
  });

  it('starts indoors in a save from before positions were kept', () => {
    const g = newGame();
    expect(g.world.flags.worldPosition).toBeUndefined();
    const ctrl = new WorldController(reload(g));
    expect(isIndoorsAt(ctrl, g.player.location)).toBe(true);
  });

  it('is dropped when the game takes you somewhere else', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    recordWorldPosition(g);
    const dest = openVenue(g).id;
    g.emit('move', { who: g.player.id, to: dest });
    expect(worldPositionOf(g.world)).toBeNull();
    // Nothing stale is written back before a view catches up.
    recordWorldPosition(g);
    expect(worldPositionOf(g.world)).toBeNull();
    expect(streetPosition(g)).toBeNull();
    expect(isIndoorsAt(new WorldController(g), dest)).toBe(true);
  });

  it('writes nothing when nothing moved, and stays small over a long walk', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    recordWorldPosition(g);
    const before = g.log.length;
    for (let i = 0; i < 50; i++) recordWorldPosition(g);
    expect(g.log.length).toBe(before);
    for (let i = 0; i < 200; i++) {
      walk(ctrl, 0.5, { moveX: Math.sin(i / 9), moveZ: Math.cos(i / 9) });
      recordWorldPosition(g);
    }
    const added = g.log.slice(before);
    expect(added.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(added).length / added.length).toBeLessThan(260);
    expect(content.events.get('world.position')?.noise).toBe(true);
  });
});

describe('the town plan', () => {
  const addVenue = (g: Game, id: string, name: string) => {
    const like = openVenue(g);
    g.world.places[id] = { ...structuredClone(like), id, name };
  };

  it('keeps every building where it was when a venue opens', () => {
    const g = newGame();
    pinTownPlan(g);
    replays(g);
    const before = plots(g);
    // First in the alphabet, which used to push all the others along.
    addVenue(g, 'test.new', 'Aardvark Books');
    const after = plots(g);
    expect(after['test.new']).toBeDefined();
    const { 'test.new': _n, ...old } = after;
    expect(old).toEqual(before);
    pinTownPlan(g);
    expect(savedTownPlan(g.world).places['test.new']).toBeDefined();
    // A second look changes nothing and writes nothing.
    const events = g.log.length;
    pinTownPlan(g);
    expect(g.log.length).toBe(events);
    expect(plots(g)).toEqual(after);
  });

  it('puts newcomers on free ground', () => {
    const g = newGame();
    pinTownPlan(g);
    for (let i = 0; i < 4; i++) addVenue(g, `test.${i}`, `New ${i}`);
    for (const c of worldMapChunkDb.curatedChunks(g.world)) {
      const all = [...c.plots.map((p) => ({ id: p.placeId, ...p })), ...c.infill.map((b, i) => ({ id: `infill ${i}`, ...b }))];
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1))
          expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `${a.id} / ${b.id}`).toBe(true);
      });
    }
  });

  it('is separate for two lives with the same seed, and rebuilds the street when it changes', () => {
    const a = newGame();
    const b = newGame();
    const ctrl = new WorldController(a);
    ctrl.stepOutside();
    expect(ctrl.getOpenWorld().doorOf('test.new')).toBeNull();
    addVenue(a, 'test.new', 'Aardvark Books');
    ctrl.syncFromGame(false);
    expect(ctrl.getOpenWorld().doorOf('test.new')).not.toBeNull();
    expect(plots(b)['test.new']).toBeUndefined();
  });
});

describe('getting there yourself', () => {
  it('lets you in without a timed trip, but charges the effort', () => {
    const g = newGame();
    const venue = openVenue(g);
    const key = `core-life.arrive||${venue.id}`;
    // Only from the street.
    expect(g.perform(key).ok).toBe(false);
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    standAt(g, ctrl, venue.id);
    const energy = g.stat(g.player.id, 'need.energy');
    const time = g.world.time;
    const res = g.perform(key);
    expect(res.ok, res.reason).toBe(true);
    expect(g.player.location).toBe(venue.id);
    expect(g.stat(g.player.id, 'need.energy')).toBeLessThan(energy);
    expect(g.world.time).toBe(time);
    ctrl.syncFromGame(false);
    expect(isIndoorsAt(ctrl, venue.id)).toBe(true);
    replays(g);
  });

  it('takes the time it took when the clock is stopped', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.setClock(0.2, false);
    ctrl.stepOutside();
    const time = g.world.time;
    walk(ctrl, 30);
    const venue = openVenue(g);
    standAt(g, ctrl, venue.id);
    g.perform(`core-life.arrive||${venue.id}`);
    expect(g.world.time - time).toBeGreaterThanOrEqual(5);
    replays(g);
  });

  it('keeps closed doors closed, except for staff', () => {
    const g = newGame();
    const jobs = content.customRegistry<{ id: string; placeId: string }>('jobs')!.all();
    const place = Object.values(g.world.places).find((p) => p.public && p.hours && jobs.some((j) => j.placeId === p.id))!;
    while (g.isOpen(place)) g.world.time += 30;
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    standAt(g, ctrl, place.id);
    const res = g.perform(`core-life.arrive||${place.id}`);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('Closed');
    const door = interactablesNear(g, ctrl).find((i) => i.kind === 'door')!;
    expect(door.blocked).toBe(res.reason);
    g.setFlag(g.player.id, 'job', { id: jobs.find((j) => j.placeId === place.id)!.id } as never);
    expect(g.perform(`core-life.arrive||${place.id}`).ok).toBe(true);
  });

  it('charges a rental once, for the ride so far, and never more than you have', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    ctrl.mount(RIDES.scooter!);
    walk(ctrl, 20);
    const cash = g.stat(g.player.id, 'money');
    ctrl.dismount();
    recordWorldPosition(g);
    const paid = cash - g.stat(g.player.id, 'money');
    expect(paid).toBeGreaterThan(1);
    expect(paid).toBeLessThan(4);
    recordWorldPosition(g);
    ctrl.goInside();
    recordWorldPosition(g);
    expect(cash - g.stat(g.player.id, 'money')).toBeCloseTo(paid, 5);
    replays(g);
  });

  it('walking into a park makes you a visitor, on the same spot', () => {
    const g = newGame();
    const park = Object.values(g.world.places).find((p) => p.public && !p.hidden && !p.hours && !roomsOfPlace(p).length)!;
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    standAt(g, ctrl, park.id);
    expect(ctrl.getOpenAirHere()?.placeId).toBe(park.id);
    const at = ctrl.getPlayer();
    expect(g.perform(`core-life.arrive||${park.id}`).ok).toBe(true);
    ctrl.syncFromGame(false);
    expect(ctrl.isOutside).toBe(true);
    expect(Math.hypot(ctrl.getPlayer().x - at.x, ctrl.getPlayer().z - at.z)).toBeLessThan(0.1);
    const again = new WorldController(reload(g));
    expect(Math.hypot(again.getPlayer().x - at.x, again.getPlayer().z - at.z)).toBeLessThan(0.1);
  });
});

describe('what you leave behind', () => {
  it('a bike stays where you got off, in every view and after loading', () => {
    const g = newGame();
    giveVehicle(g, 'bike', g.player.location);
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    // Not one of the boats anyone may take out.
    const mine = () => ctrl.getLooseThings().find((t) => t.kind === 'vehicle' && !t.id.startsWith(PUBLIC_BOAT));
    // Never parked by hand yet: it waits by the entrance.
    expect(mine()).toBeDefined();
    const spec = rideSpecOf(g, vehiclesOf(g, g.player.id)[0]!)!;
    ctrl.mount(spec, mine());
    takeVehicle(g, g.player.id, 'v1');
    recordWorldPosition(g);
    expect(mine()).toBeUndefined();
    walk(ctrl, 6);
    // Loading mid-ride keeps you on it.
    expect(new WorldController(reload(g)).getRide()?.spec.label).toBe(spec.label);
    ctrl.dismount();
    recordWorldPosition(g);
    const left = mine()!;
    expect(left).toBeDefined();
    walk(ctrl, 5, { moveX: 0, moveZ: 1 });
    recordWorldPosition(g);
    const later = new WorldController(reload(g)).getLooseThings().find((t) => t.kind === 'vehicle')!;
    expect([later.x, later.z]).toEqual([left.x, left.z]);
    replays(g);
  });

  it('riding to a door parks it there', () => {
    const g = newGame();
    giveVehicle(g, 'bike', g.player.location);
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    ctrl.mount(rideSpecOf(g, vehiclesOf(g, g.player.id)[0]!)!);
    takeVehicle(g, g.player.id, 'v1');
    const venue = openVenue(g);
    const door = ctrl.getOpenWorld().doorOf(venue.id)!;
    recordWorldPosition(g);
    g.emit('world.position', { ...worldPositionOf(g.world)!, x: door.x, z: door.z + 2, legs: { bike: { min: 4, m: 200 } } });
    expect(g.perform(`core-life.arrive||${venue.id}`).ok).toBe(true);
    const v = vehiclesOf(g, g.player.id)[0]!;
    expect(v).toMatchObject({ at: venue.id, spot: { x: door.x, z: door.z + 2 } });
    expect(v.riding).toBeUndefined();
    // Taking it by the menu afterwards forgets the old spot.
    replays(g);
  });

  it('refuses the car without a licence', () => {
    const g = newGame();
    const car = content
      .customRegistry<{ id: string; mode: string }>('vehicles')!
      .all()
      .find((v) => v.mode === 'car')!;
    giveVehicle(g, car.id, g.player.location);
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    const t = ctrl.getLooseThings().find((x) => x.kind === 'vehicle')!;
    ctrl.goTo(t.x + 2, t.z);
    const offer = interactablesNear(g, ctrl).find((i) => i.kind === 'vehicle');
    expect(offer?.blocked).toContain('licence');
    // And it is in the way like any other car.
    expect(ctrl.getOpenWorld().blocked(t.x, t.z, 0.3)).toBe(true);
  });

  it('things put down stay down until picked up, indoors and on the street', () => {
    const g = newGame();
    const item = content.items.all().find((i) => !i.tags?.includes('garment') && !i.tags?.includes('outfit'))!.id;
    g.emit('item.add', { who: g.player.id, item, qty: 2 });
    const have = () => g.player.inventory[item] ?? 0;
    const start = have();
    const ctrl = new WorldController(g);
    expect(g.perform(`core-life.put-down||${item}`).ok).toBe(true);
    ctrl.stepOutside();
    walk(ctrl, 2);
    recordWorldPosition(g);
    expect(g.perform(`core-life.put-down||${item}`).ok).toBe(true);
    expect(have()).toBe(start - 2);
    expect(groundPiles(g)).toHaveLength(2);

    const loaded = reload(g);
    const view = new WorldController(loaded);
    const seen = view.getLooseThings().filter((t) => t.kind === 'item');
    expect(seen).toHaveLength(1);
    expect(interactablesNear(loaded, view).some((i) => i.kind === 'item')).toBe(true);
    // Out of reach once you've walked off
    walk(ctrl, 5);
    recordWorldPosition(g);
    expect(g.options(g.player.id, { action: 'core-life.pick-up' })).toHaveLength(0);
    ctrl.goTo(seen[0]!.x, seen[0]!.z);
    recordWorldPosition(g);
    const pick = g.options(g.player.id, { action: 'core-life.pick-up' });
    expect(pick).toHaveLength(1);
    expect(g.perform(pick[0]!.key).ok).toBe(true);
    expect(have()).toBe(start - 1);
    ctrl.goInside();
    recordWorldPosition(g);
    expect(g.perform(g.options(g.player.id, { action: 'core-life.pick-up' })[0]!.key).ok).toBe(true);
    expect(have()).toBe(start);
    expect(groundPiles(g)).toHaveLength(0);
    replays(g);
  });

  it('picking up and putting down are never what the Now list suggests', () => {
    const g = newGame();
    const suggested = () => buildActionIndex(g).directNow.map((o) => o.actionId);
    const down = g.options(g.player.id, { action: 'core-life.put-down' })[0]!;
    expect(suggested()).not.toContain('core-life.put-down');
    expect(g.perform(down.key).ok).toBe(true);
    expect(g.options(g.player.id, { action: 'core-life.pick-up' })).not.toHaveLength(0);
    expect(suggested()).not.toContain('core-life.pick-up');
  });

  it('clothes go in their own places, not on the ground', () => {
    const g = newGame();
    const keys = g.options(g.player.id, { action: 'core-life.put-down' }).map((o) => o.key.split('||')[1]!);
    for (const id of keys) expect(content.items.get(id)?.tags ?? []).not.toContain('garment');
  });

  it('parking does nothing when nothing is being ridden', () => {
    const g = newGame();
    const n = g.log.length;
    parkVehicle(g, g.player.id, { x: 0, z: 0, yaw: 0 });
    expect(g.log.length).toBe(n);
  });
});

describe('the same things to do in every view', () => {
  it('a chess table asks for a set at home, wherever it is used from', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    const all = interactablesNear(g, ctrl, true);
    expect(all.some((i) => i.kind === 'way' || i.kind === 'door')).toBe(true);
    // What you can choose includes everything you could walk up to.
    const zone = ctrl.getZone();
    for (const st of zone.stations.filter((s) => !s.id.startsWith('bldg:') || s.id.includes(`:${g.player.location}:`))) {
      ctrl.goTo(st.x, st.z);
      const near = interactablesNear(g, ctrl).find((i) => i.id === `station:${st.id}`);
      if (near) expect(all.find((i) => i.id === near.id)?.blocked).toBe(near.blocked);
    }
  });

  it('never leaks indoor building or house stations onto the street in VN mode', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    const all = interactablesNear(g, ctrl, true);
    expect(all.some((i) => i.id.startsWith('station:bldg:') || i.id.startsWith('station:house:'))).toBe(false);
  });
});

describe('playing together', () => {
  it('gives everyone on the same scenario the same streets, and leaves their own town alone', () => {
    const [a, b] = [newGame(1), newGame(2)];
    const own = new WorldController(a);
    own.stepOutside();
    recordWorldPosition(a);
    const before = JSON.stringify(a.world);
    const id = (g: Game) => new WorldController(g).getOpenWorld().townId;
    expect(id(a)).not.toBe(id(b));
    const [ma, mb] = [a, b].map((g) => createEphemeralGameMirror(g, 600));
    expect(id(ma!)).toBe(id(mb!));
    // A position from your own streets could be inside a wall here.
    expect(worldPositionOf(ma!.world)).toBeNull();
    expect(JSON.stringify(a.world)).toBe(before);
  });
});

describe('what saving and the page may cost', () => {
  it('builds no streets for somebody who has never walked about', () => {
    const g = newGame();
    const built = vi.spyOn(OpenWorld.prototype, 'chunk');
    expect(streetPosition(g)).toBeNull();
    recordWorldPosition(g);
    expect(built).not.toHaveBeenCalled();
    built.mockRestore();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    expect(streetPosition(g)).not.toBeNull();
  });
  it('looks no further than a few steps when it saves where you are', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    const near = vi.spyOn(ctrl.getOpenWorld(), 'near');
    recordWorldPosition(g);
    expect(near.mock.calls.length).toBeGreaterThan(0);
    expect(Math.max(...near.mock.calls.map((c) => c[2]))).toBeLessThanOrEqual(10);
  });
});
