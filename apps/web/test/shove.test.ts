import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  cartOf,
  lanesOf,
  takeVehicle,
  updateVehicle,
  laneYaw,
  modsForSetting,
  onRoad,
  roadsOf,
  setVehicles,
  settingScenarios,
  shovedCars,
  spotId,
  stripsOf,
  trafficOf,
  settleStreet,
  vehiclesOf,
  worldMapChunkDb,
  CHUNK_METRES,
  type OwnedVehicle,
} from '@lifesim/bundled';
import { interactablesNear } from '../src/lib/world/interactables';
import { boxesFor, bump, drawn, farFrom, rolling, rounds, stands, touching, type Body } from '../src/lib/world/shove';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { StreetScene } from '../src/lib/world/street-scene';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const body = (more: Partial<Body> = {}): Body => ({
  id: 'a',
  x: 0,
  z: 0,
  yaw: 0,
  w: 1.8,
  d: 4,
  mass: 1200,
  vx: 0,
  vz: 0,
  spin: 0,
  rolls: 2.2,
  ...more,
});
const city = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS)).content;

/** On a long straight street with no traffic. `at` is metres along it from its middle, `off` metres right of the middle. */
function street(
  vehicles: (on: (at: number, off?: number, turn?: number) => { x: number; z: number; yaw: number }) => Partial<OwnedVehicle>[],
  traffic = false,
) {
  const game = Game.create(city, settingScenarios(city, 'city')[0]!.id, { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const me = game.player.id;
  game.setFlag(me, 'drivingLicence', true);
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const start = ctrl.getPlayer();
  const [cx, cz] = [Math.floor(start.x / CHUNK_METRES), Math.floor(start.z / CHUNK_METRES)];
  const run = roadsOf(worldMapChunkDb.getChunk(game.world, cx, cz))
    .runs.filter((r) => r.kind.city && stripsOf(r.kind).some((s) => s.use === 'parking'))
    .sort((a, b) => Math.max(...b.spans.map((s) => s.to - s.from)) - Math.max(...a.spans.map((s) => s.to - s.from)))[0]!;
  const span = [...run.spans].sort((a, b) => b.to - b.from - (a.to - a.from))[0]!;
  const yaw = laneYaw(run.axis, 1);
  const on = (at: number, off = 0, turn = 0) => ({ ...onRoad(run, (span.from + span.to) / 2 + at, off), yaw: yaw + turn });
  setVehicles(
    game,
    me,
    vehicles(on).map((v, i) => ({ uid: `v${i}`, kind: 'hatchback', at: game.player.location, ...v })),
  );
  if (!traffic) trafficOf(game.world).step = () => {};
  const p = on(0, 0);
  ctrl.goTo(p.x, p.z);
  const thing = (id: string) => ctrl.getLooseThings().find((t) => t.id === id);
  const along = (q: { x: number; z: number }) => (q.x - p.x) * Math.sin(yaw) + (q.z - p.z) * Math.cos(yaw);
  const drive = (seconds: number, throttle: number, steer = 0) => {
    for (let i = 0; i < seconds * 60; i++) ctrl.step(1 / 60, { throttle, steer });
  };
  const getIn = (id: string) => {
    const it = thing(id)!;
    takeVehicle(game, me, id);
    const on = ctrl.mount(it.spec!, it);
    ctrl.getLooseThings();
    return on;
  };
  return { getIn, game, ctrl, me, on, thing, along, drive, yaw, run, open: ctrl.getOpenWorld(), shoving: ctrl.getShoving() };
}

describe('boxes against each other', () => {
  it('know when they touch, how deep, and which way is out', () => {
    expect(touching(body(), body({ z: 4.1 }))).toBeNull();
    const hit = touching(body(), body({ z: 3.8 }))!;
    expect(hit.depth).toBeCloseTo(0.2, 5);
    expect([hit.nx, hit.nz].map((v) => Math.round(v * 100) / 100)).toEqual([0, 1]);
    // Askew, corner to side: apart by the box around them, but not by their real shape.
    expect(touching(body({ yaw: Math.PI / 4 }), body({ x: 2.6, z: 2.6, yaw: -Math.PI / 4 }))).toBeNull();
    expect(farFrom(body({ yaw: Math.PI / 2 }), 3, 0)).toBeCloseTo(1, 5);
  });

  it('share their speed by weight, and lose none of the push', () => {
    const [a, b] = [body({ vz: 6 }), body({ id: 'b', z: 3.9, mass: 300 })];
    bump(a, b, touching(a, b)!);
    expect(a.mass * a.vz + b.mass * b.vz).toBeCloseTo(1200 * 6, 3);
    expect(b.vz).toBeGreaterThan(a.vz);
    expect(a.vz).toBeGreaterThan(3);
    // Off centre it turns as well.
    const [c, d] = [body({ x: 1.2, vz: 6 }), body({ id: 'd', z: 3.9 })];
    bump(c, d, touching(c, d)!);
    expect(Math.abs(d.spin)).toBeGreaterThan(0.2);
    // Parting already: nothing to pass on.
    const [e, f] = [body({ vz: -1 }), body({ z: 3.9 })];
    bump(e, f, touching(e, f)!);
    expect([e.vz, f.vz]).toEqual([-1, 0]);
  });

  it('roll on along their wheels, but not sideways, and come to a stop', () => {
    const go = (b: Body) => {
      let n = 0;
      while (!stands(b) && n++ < 2000) Object.assign(b, rolling(b, 1 / 60));
      return Math.hypot(b.x, b.z);
    };
    const [along, across] = [go(body({ vz: 5 })), go(body({ vx: 5 }))];
    expect(along).toBeGreaterThan(4);
    expect(along).toBeLessThan(8);
    expect(across).toBeLessThan(along / 2);
  });

  it('are filled by the rounds and boxes that stand for them', () => {
    for (const b of [body(), body({ yaw: 0.6 }), body({ w: 4, d: 1.8, yaw: 0.6 })]) {
      for (const r of rounds(b)) expect(farFrom(b, r.x, r.z)).toBe(0);
      const ends = rounds(b);
      expect(Math.hypot(ends[0]!.x - ends.at(-1)!.x, ends[0]!.z - ends.at(-1)!.z)).toBeCloseTo(2.2, 1);
      for (const q of boxesFor(b, 1.5)) expect(farFrom(b, (q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2)).toBe(0);
    }
  });

  it('swing in behind what draws them', () => {
    let b = { x: 0, z: 0, yaw: 0, w: 1.8, d: 4 };
    for (let i = 1; i <= 200; i++) b = { ...b, ...drawn(b, i * 0.1, 2.3, 2.3) };
    expect(b.yaw).toBeCloseTo(Math.PI / 2, 1);
    expect(b.x).toBeCloseTo(20 - 2.3, 1);
  });
});

describe('cars that meet', () => {
  it('push each other along, and stay where they end up', () => {
    const { getIn, game, ctrl, me, thing, along, drive, on } = street((at) => [{ spot: at(-14) }, { spot: at(0) }]);
    const other = thing('v1')!;
    expect(getIn('v0')).toBe(true);
    let closest = Infinity;
    for (let i = 0; i < 60 * 5; i++) {
      ctrl.step(1 / 60, { throttle: i < 150 ? 1 : 0 });
      const [m, r] = [ctrl.getShoving().body('v1'), ctrl.getRide()!];
      if (m) closest = Math.min(closest, along(m) - along(r.state));
    }
    // Bumper to bumper, never inside one another.
    expect(closest).toBeGreaterThan((other.d + ctrl.getRide()!.spec.d) / 2 - 0.12);
    drive(3, 0);
    const now = thing('v1')!;
    expect(along(now)).toBeGreaterThan(along(other) + 1);
    expect(Math.abs(now.yawRad - other.yawRad)).toBeLessThan(0.2);
    const saved = vehiclesOf(game, me).find((v) => v.uid === 'v1')!;
    expect(saved.spot).toEqual({ x: expect.closeTo(now.x, 1), z: expect.closeTo(now.z, 1), yaw: expect.closeTo(now.yawRad, 1) });
    // And there it is in the way.
    expect(ctrl.getOpenWorld().blocked(now.x, now.z, 0.3)).toBe(true);
    expect(ctrl.getOpenWorld().blocked(on(0).x, on(0).z, 0.3)).toBe(along(now) < 2.4);
  });

  it('weigh what they weigh: a bicycle hardly moves a car, and is stopped by it', () => {
    const { getIn, ctrl, thing, along, drive } = street((at) => [{ kind: 'bike', spot: at(-9) }, { spot: at(0) }]);
    const was = along(thing('v1')!);
    getIn('v0');
    drive(5, 1);
    drive(1, 0);
    expect(along(thing('v1')!) - was).toBeLessThan(0.4);
    expect(along(ctrl.getRide()!.state)).toBeLessThan(along(thing('v1')!) - 2.4);
  });

  it('do not go through a wall when there is nowhere to go', () => {
    const { getIn, ctrl, drive, open, thing, shoving } = street((at) => [{ spot: at(-2, 1, Math.PI / 2) }, { spot: at(-2, 5.6, Math.PI / 2) }]);
    const spec = thing('v0')!.spec!;
    getIn('v0');
    for (let i = 0; i < 600; i++) {
      ctrl.step(1 / 60, { throttle: 1 });
      const m = shoving.body('v1');
      if (m) expect(open.besidesWheels(() => open.blocked(m.x, m.z, 0.8))).toBe(false);
    }
    drive(2, 0);
    const [a, b] = [ctrl.getRide()!.state, thing('v1')!];
    expect(touching({ ...a, yaw: a.yawRad, w: spec.w, d: spec.d }, { ...b, yaw: b.yawRad })?.depth ?? 0).toBeLessThan(0.05);
  });

  it('push other people’s cars out of their place too, until their owners fetch them', () => {
    const { getIn, game, ctrl, thing, open, run, on } = street((at) => [{ spot: at(-30) }]);
    const near = on(0);
    const parked = open
      .parkedCars(near.x, near.z, 45)
      .sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0]!;
    const id = spotId(parked.x, parked.z);
    const yaw = laneYaw(run.axis, 1);
    const from = { x: parked.x - Math.sin(yaw) * 6, z: parked.z - Math.cos(yaw) * 6, yawRad: yaw };
    getIn('v0');
    Object.assign(ctrl.getRide()!.state, from, { speed: 8 });
    const scene = new StreetScene(createWorldMaterials({ cel: true, ink: '#222222' }));
    for (let i = 0; i < 40; i++) scene.update(open, near.x, near.z);
    const meshes = () => {
      const out: object[] = [];
      scene.group.traverse((o) => out.push(o));
      return out;
    };
    const before = new Set(meshes());
    for (let i = 0; i < 360; i++) ctrl.step(1 / 60, { throttle: 0 });
    const moved = ctrl.getLooseThings().find((t) => t.id === `street:${id}`)!;
    expect(Math.hypot(moved.x - parked.x, moved.z - parked.z)).toBeGreaterThan(0.5);
    expect(shovedCars(game.world)[id]).toBeTruthy();
    expect(open.parkedCars(parked.x, parked.z, 1)).toHaveLength(0);
    expect(open.near(parked.x, parked.z, 5).some((c) => c.objects.some((o) => o.id === parked.id))).toBe(false);
    // What the views draw of that street is the same but for the one car.
    scene.update(open, near.x, near.z);
    expect(meshes().filter((m) => !before.has(m)).length).toBeLessThan(before.size * 0.2);
    expect(meshes().length).toBe(before.size);
    game.advance(780);
    ctrl.getLooseThings();
    expect(ctrl.getLooseThings().some((t) => t.id === `street:${id}`)).toBe(false);
    expect(open.parkedCars(parked.x, parked.z, 1)).toHaveLength(1);
  });

  it('knock what drives by out of its lane, which then finds its way back', () => {
    const { ctrl, game, shoving } = street((at) => [{ spot: at(-30) }], true);
    const traffic = trafficOf(game.world);
    for (let i = 0; i < 60; i++) ctrl.step(1 / 30, {});
    const car = traffic.cars.find((c) => c.speed > 2)!;
    traffic.knock(car.id, { vx: Math.cos(car.yaw) * 3, vz: -Math.sin(car.yaw) * 3, spin: 0.8 });
    const [x, z] = [car.x, car.z];
    traffic.step(1 / 30, { x, z }, [], 12, shoving.hasRoom);
    for (let i = 0; i < 40; i++) traffic.step(1 / 30, { x, z }, [], 12, shoving.hasRoom);
    expect(Math.hypot(car.x - x, car.z - z)).toBeGreaterThan(0.5);
    expect(car.speed).toBe(0);
    for (let i = 0; i < 1500 && traffic.knockOf(car.id); i++) traffic.step(1 / 30, { x, z }, [], 12, shoving.hasRoom);
    expect(traffic.knockOf(car.id)).toBeUndefined();
  });
});

describe('something left in the lane', () => {
  it('is driven round, not into and not waited for', () => {
    const lane = (kind: Parameters<typeof lanesOf>[0]) => lanesOf(kind).find((l) => l.dir === 1)!.at;
    const { ctrl, game, run, along, on, shoving } = street((at) => [{ spot: at(-8) }], true);
    const spot = on(-8, lane(run.kind));
    updateVehicle(game, game.player.id, 'v0', (v) => ({ ...v, spot }));
    const off = on(-8, 7.5);
    ctrl.goTo(off.x, off.z);
    ctrl.getLooseThings();
    const box = { x: spot.x, z: spot.z, yaw: spot.yaw, w: 1.8, d: 4 };
    const traffic = trafficOf(game.world);
    const [before, past] = [new Set<number>(), new Set<number>()];
    for (let i = 0; i < 20 * 200 && past.size < 3; i++) {
      ctrl.step(1 / 20, {});
      for (const c of traffic.cars) {
        expect(touching({ ...c, w: c.w - 0.2, d: c.d - 0.2 }, box), `car ${c.id}`).toBeNull();
        if (Math.cos(c.yaw - spot.yaw) < 0.9 || Math.abs(farFrom({ ...box, d: 400, w: 9 }, c.x, c.z)) > 0) continue;
        const at = along(c) - along(spot);
        if (at < -5 && at > -20) before.add(c.id);
        if (at > 5 && before.has(c.id)) past.add(c.id);
      }
    }
    expect(past.size).toBeGreaterThanOrEqual(3);
    expect(shoving.isMoving('v0')).toBe(false);
  }, 60_000);
});

describe('by hand', () => {
  it('a cart rolls more easily than a car, walks behind you by its shafts, and stays where you leave it', () => {
    const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
    const game = Game.create(town, settingScenarios(town, 'aldermere')[0]!.id, { seed: 11, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    const spot = { x: 150, z: 95, yaw: Math.PI / 2 };
    game.setFlag(game.player.id, 'cart', { at: game.player.location, spot });
    trafficOf(game.world).step = () => {};
    const ctrl = new WorldController(game);
    ctrl.stepOutside();
    const cart = ctrl.getLooseThings().find((t) => t.id === 'cart')!;
    ctrl.goTo(spot.x + cart.d / 2 + 0.5, spot.z);
    expect(ctrl.takeHold()).toBe(true);
    for (let i = 0; i < 60 * 6; i++) ctrl.step(1 / 60, { moveX: 1, moveZ: 0 });
    // Between the shafts, facing the way they go.
    expect(ctrl.getPlayer().yawRad).toBeCloseTo(Math.PI / 2, 1);
    expect(ctrl.getShoving().body('cart')!.x).toBeGreaterThan(spot.x + 6);
    ctrl.getShoving().letGo();
    for (let i = 0; i < 240; i++) ctrl.step(1 / 60, {});
    const now = ctrl.getLooseThings().find((t) => t.id === 'cart')!;
    expect(now.x).toBeGreaterThan(spot.x + 6);
    expect((cartOf(game, game.player.id)!.spot as { x: number }).x).toBeCloseTo(now.x, 1);
  });

  it('a car can be pushed and pulled from either end, and let go of', () => {
    const { ctrl, thing, along, on, game } = street((at) => [{ spot: at(0) }]);
    const car = thing('v0')!;
    const behind = on(-car.d / 2 - 0.5);
    ctrl.goTo(behind.x, behind.z);
    const offer = () => interactablesNear(game, ctrl).filter((i) => i.kind === 'shove');
    expect(offer().map((i) => i.verb)).toEqual(['Push or pull']);
    expect(ctrl.takeHold()).toBe(true);
    expect(offer().map((i) => i.verb)).toEqual(['Let go']);
    const way = { x: Math.sin(car.yawRad), z: Math.cos(car.yawRad) };
    const walk = (s: number, dir: number) => {
      for (let i = 0; i < s * 60; i++) ctrl.step(1 / 60, { moveX: way.x * dir, moveZ: way.z * dir });
    };
    walk(5, 1);
    const pushed = along(ctrl.getShoving().body('v0')!);
    // It weighs more than a ton: it goes, but slowly.
    expect(pushed).toBeGreaterThan(1);
    expect(pushed).toBeLessThan(3);
    // Still behind it, hands on the boot.
    expect(along(ctrl.getPlayer())).toBeCloseTo(pushed - car.d / 2 - 0.42, 1);
    expect(ctrl.getPlayer().locomotion).toBe('walk');
    // It has to be stopped first, and pulling is harder than pushing.
    walk(8, -1);
    expect(along(ctrl.getShoving().body('v0')!)).toBeLessThan(pushed - 1);
    ctrl.getShoving().letGo();
    for (let i = 0; i < 180; i++) ctrl.step(1 / 60, {});
    expect(thing('v0')).toBeTruthy();
    expect(ctrl.getShoving().isMoving('v0')).toBe(false);
  });

  it('is not offered along its side, nor for something with nobody’s strength to move', () => {
    const { ctrl, on, shoving } = street((at) => [{ spot: at(0) }]);
    const side = on(0.4, 1.6);
    ctrl.goTo(side.x, side.z);
    expect(shoving.inReach(side.x, side.z)).toBeNull();
  });

  const parked = () => {
    const s = street(() => []);
    const cars = [...s.open.parkedCars(s.ctrl.getPlayer().x, s.ctrl.getPlayer().z, 60)];
    // The end of one with room to stand behind it.
    const spot = cars.flatMap((o) => [-1, 1].map((e) => ({ x: o.x + (Math.sin(s.yaw) * e * (Math.max(o.w, o.d) + 0.9)) / 2, z: o.z + (Math.cos(s.yaw) * e * (Math.max(o.w, o.d) + 0.9)) / 2, e }))); // prettier-ignore
    const at = spot.find((q) => {
      s.ctrl.goTo(q.x, q.z);
      const p = s.ctrl.getPlayer();
      return s.shoving.inReach(p.x, p.z)?.id.startsWith('street:');
    })!;
    const offer = () => interactablesNear(s.game, s.ctrl).find((i) => i.kind === 'shove');
    const look = (visual: object) => s.game.setFlag(s.me, 'visualLook', visual as never);
    return { ...s, at, offer, look };
  };

  it('somebody else’s parked car has its brakes on: no human moves it, but a giant drags it away', () => {
    const { ctrl, at, offer, look, shoving, yaw } = parked();
    expect(offer()!.blocked).toMatch(/brakes on.*times your strength/);
    expect(ctrl.takeHold()).toBe(false);
    look({ muscleTonePct: '100', buildPct: '132', heightPct: '118', shoulderPct: '126' });
    expect(offer()!.blocked).toMatch(/brakes on/);
    look({ speciesModel: 'giant', muscleTonePct: '100', buildPct: '120' });
    expect(offer()!.blocked).toBeNull();
    expect(ctrl.takeHold()).toBe(true);
    const id = shoving.hold!.id;
    const from = { ...shoving.body(id)! };
    // Away from the row it stands in, whichever way that is.
    for (let i = 0; i < 180; i++) ctrl.step(1 / 60, { moveX: Math.sin(yaw) * at.e, moveZ: Math.cos(yaw) * at.e });
    const now = shoving.body(id)!;
    expect(Math.hypot(now.x - from.x, now.z - from.z)).toBeGreaterThan(0.4);
  });

  it('a harpy can’t move a car of her own, a human can, and it is steered, not swung round', () => {
    const { ctrl, thing, on, game, me, shoving } = street((at) => [{ spot: at(0) }]);
    const car = thing('v0')!;
    const behind = on(-car.d / 2 - 0.5);
    ctrl.goTo(behind.x, behind.z);
    const offer = () => interactablesNear(game, ctrl).find((i) => i.kind === 'shove')!;
    game.setFlag(me, 'visualLook', { speciesModel: 'harpy-avian' });
    expect(offer().blocked).toMatch(/Too heavy/);
    expect(ctrl.takeHold()).toBe(false);
    game.setFlag(me, 'visualLook', {});
    expect(offer().blocked).toBeNull();
    expect(ctrl.takeHold()).toBe(true);
    const yaw = shoving.body('v0')!.yaw;
    const [x, z] = [Math.cos(yaw), -Math.sin(yaw)];
    // Only sideways: it stays as it is.
    for (let i = 0; i < 120; i++) ctrl.step(1 / 60, { moveX: x, moveZ: z });
    expect(shoving.body('v0')!.yaw).toBeCloseTo(yaw, 3);
    for (let i = 0; i < 240; i++) ctrl.step(1 / 60, { moveX: x * 0.5 + Math.sin(yaw), moveZ: z * 0.5 + Math.cos(yaw) });
    expect(shoving.body('v0')!.yaw).toBeGreaterThan(yaw + 0.05);
  });

  it('tires them out, and they let go when they have nothing left', () => {
    const { ctrl, thing, on, game, me, shoving, yaw } = street((at) => [{ spot: at(-20) }]);
    const car = thing('v0')!;
    const behind = on(-20 - car.d / 2 - 0.5);
    ctrl.goTo(behind.x, behind.z);
    game.addStats(me, { 'need.energy': 32 - game.stat(me, 'need.energy') });
    ctrl.setClock(4, true);
    expect(ctrl.takeHold()).toBe(true);
    let seconds = 0;
    for (; seconds < 60 && shoving.hold; seconds += 0.1) ctrl.step(0.1, { moveX: Math.sin(yaw), moveZ: Math.cos(yaw) });
    expect(shoving.hold).toBeNull();
    expect(seconds).toBeGreaterThan(3);
    recordWorldPosition(game);
    settleStreet(game, false);
    expect(game.stat(me, 'need.energy')).toBeLessThan(28);
  });
});

describe('on a towbar', () => {
  const hitched = () => {
    const s = street((at) => [{ spot: at(-20) }, { spot: at(-26) }]);
    s.getIn('v0');
    s.ctrl.step(1 / 60, {});
    return s;
  };
  it('comes along, round bends as well, and is left where it stops', () => {
    const { ctrl, game, shoving, thing, drive, me } = hitched();
    const offer = () => interactablesNear(game, ctrl).filter((i) => i.kind === 'shove');
    expect(offer().map((i) => i.verb)).toEqual(['Hitch it up']);
    expect(ctrl.hitchUp()).toBe(true);
    expect(offer().map((i) => i.verb)).toEqual(['Unhitch it']);
    const spec = ctrl.getRide()!.spec;
    const far = () => {
      const [a, b] = [ctrl.getRide()!.state, shoving.body('v1')!];
      return { gap: Math.hypot(a.x - b.x, a.z - b.z), deep: touching({ ...a, yaw: a.yawRad, w: spec.w, d: spec.d }, b)?.depth ?? 0 };
    };
    const start = { ...ctrl.getRide()!.state };
    for (let i = 0; i < 60 * 6; i++) {
      ctrl.step(1 / 60, { throttle: 0.6, steer: i > 120 ? Math.sin(i / 40) * 0.5 : 0 });
      expect(far().gap).toBeLessThan(spec.d + 1.1);
      expect(far().deep).toBeLessThan(0.06);
    }
    const now = ctrl.getRide()!.state;
    expect(Math.hypot(now.x - start.x, now.z - start.z)).toBeGreaterThan(12);
    // Saved on the way, it is saved behind the car and not where it was hitched up.
    recordWorldPosition(game);
    const saved = vehiclesOf(game, me).find((v) => v.uid === 'v1')!.spot!;
    expect(Math.hypot(saved.x - now.x, saved.z - now.z)).toBeLessThan(spec.d + 1.1);
    drive(4, 0);
    shoving.unhitch();
    for (let i = 0; i < 60; i++) ctrl.step(1 / 60, {});
    expect(thing('v1')).toBeTruthy();
  });

  it('goes round as tight as it can without their corners meeting', () => {
    for (const steer of [1, -1]) {
      const { ctrl, shoving } = hitched();
      ctrl.hitchUp();
      const spec = ctrl.getRide()!.spec;
      let [turned, was, gone] = [0, ctrl.getRide()!.state.yawRad, 0];
      for (let i = 0; i < 60 * 12; i++) {
        const { x, z } = ctrl.getRide()!.state;
        ctrl.step(1 / 60, { throttle: 0.35, steer });
        const a = ctrl.getRide()!.state;
        turned += Math.abs(a.yawRad - was);
        gone += Math.hypot(a.x - x, a.z - z);
        was = a.yawRad;
        expect(touching({ ...a, yaw: a.yawRad, w: spec.w, d: spec.d }, shoving.body('v1')!)?.depth ?? 0).toBeLessThan(0.06);
      }
      expect(gone).toBeGreaterThan(3);
      expect(turned).toBeGreaterThan(0.6);
    }
  });

  it('is still on it after getting out and in again', () => {
    const { ctrl, shoving, thing, drive } = hitched();
    ctrl.hitchUp();
    drive(2, 0.5);
    drive(5, 0);
    expect(ctrl.dismount()).toBe(true);
    for (let i = 0; i < 60; i++) ctrl.step(1 / 60, {});
    expect(shoving.tow).toBeNull();
    expect(thing('v1')).toBeTruthy();
  });

  it('makes it slower to get going', () => {
    const reach = (tow: boolean) => {
      const { ctrl, drive } = hitched();
      if (tow) ctrl.hitchUp();
      drive(1.5, 1);
      return ctrl.getRide()!.state.speed;
    };
    expect(reach(true)).toBeLessThan(reach(false) * 0.92);
  });
});
