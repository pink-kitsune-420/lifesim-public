import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, setVehicles, settingScenarios, trafficOf, vehicleDefs, vehiclesOf } from '@lifesim/bundled';
import { orderFrom } from '../src/components/world/paint-spin-2d';
import { bodyFor, carDeck, carParts, fromAfar, type CarBody, type CarBuild } from '../src/lib/world/car-parts';
import { deckParts, deckTop, keepOnDeck, onDeckToWorld, seatToward, worldToDeck } from '../src/lib/world/decks';
import { interactablesNear } from '../src/lib/world/interactables';
import { buildPartsMesh, createWorldMaterials } from '../src/lib/world/prop-mesh';
import { buildProp, turnParts, type PropPart } from '../src/lib/world/prop-parts';
import { rideSpecOf } from '../src/lib/world/street-things';
import { DRIVERS_SEEN } from '../src/lib/world/street-traffic';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const BODIES: readonly CarBody[] = ['saloon', 'hatch', 'estate', 'van', 'pickup', 'roadster', 'sedan', 'runabout', 'pod', 'buggy'];
const build = (body: CarBody, more: Partial<CarBuild> = {}): CarBuild => ({ body, w: 1.8, d: 4.1, paint: '#c65f5f', ...more });
const city = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS)).content;

/** Out in the street, with a car of one's own to get into. */
function withCar(more: object = {}) {
  const game = Game.create(city, settingScenarios(city, 'city')[0]!.id, { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const me = game.player.id;
  game.setFlag(me, 'drivingLicence', true);
  setVehicles(game, me, [{ uid: 'mine', kind: 'hatchback', at: game.player.location, ...more }]);
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const thing = ctrl.getLooseThings().find((t) => t.id === 'mine')!;
  return { game, ctrl, thing, me };
}

describe('a car in parts', () => {
  it('has seats inside it, and a wheel on the left, for every kind of body', () => {
    for (const body of BODIES) {
      const deck = carDeck(build(body));
      expect(deck.low, body).toBe(true);
      expect(deck.helm.x, body).toBeGreaterThan(0.2);
      expect(deck.seats.length, body).toBeGreaterThanOrEqual(1);
      const [back, half] = deck.sides[0]!;
      for (const s of [deck.helm, ...deck.seats]) {
        expect(Math.abs(s.x), body).toBeLessThan(half);
        expect(s.z, body).toBeGreaterThan(back);
        expect(s.z, body).toBeLessThan(deck.sides[1]![0]);
      }
      // Tall enough to sit in, and no taller than a car.
      if (deck.cabin) expect(deck.cabin.h, body).toBeGreaterThan(1.25);
      expect(deckTop(deck), body).toBeLessThan(2.2);
    }
  });

  it('shows what the workshop fits and how it was looked after', () => {
    const plain = JSON.stringify(carParts(build('hatch')));
    const seen = new Set([plain]);
    for (const mod of ['turbo-tune', 'heavy-brakes', 'reinforced-chassis', 'offroad-tires', 'cargo-rack', 'efficiency-kit']) {
      const parts = JSON.stringify(carParts(build('hatch', { mods: [mod] })));
      expect(seen.has(parts), mod).toBe(false);
      seen.add(parts);
    }
    for (const wear of [1, 2] as const) {
      const parts = JSON.stringify(carParts(build('hatch', { wear })));
      expect(seen.has(parts), `wear ${wear}`).toBe(false);
      seen.add(parts);
    }
    // All of it at once, on every body.
    for (const body of BODIES)
      for (const p of deckParts(carDeck(build(body, { wear: 2, mods: ['turbo-tune', 'reinforced-chassis', 'offroad-tires', 'cargo-rack'] }))))
        for (const n of [p.x, p.y, p.z, p.w, p.h, p.d, ...(p.top ?? []), ...(p.lean ?? [])]) expect(Number.isFinite(n), body).toBe(true);
  });

  it('stays cheap to draw, by the dozen', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const triangles = (parts: PropPart[]) => {
      let n = 0;
      buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], mats, { bevel: 0.03, ink: false }).traverse((o) => {
        const at = (o as never as { geometry?: { attributes: { position: { count: number } } } }).geometry;
        n += (at?.attributes.position.count ?? 0) / 3;
      });
      return n;
    };
    for (const body of BODIES) {
      expect(triangles(carParts(build(body))), body).toBeLessThan(1450);
      expect(triangles(deckParts(carDeck(build(body)))), `${body} with its inside`).toBeLessThan(1700);
    }
  });

  it('has tinted glass to look through, with seats behind it, whether anybody is in it or not', () => {
    for (const body of BODIES) {
      if (body === 'runabout') continue;
      const deck = carDeck(build(body));
      for (const parts of [carParts(build(body)), deckParts(deck)]) {
        const glass = parts.filter((p) => p.glass);
        expect(glass, body).toHaveLength(1);
        // Clear enough to look through, and not so clear that it seems to be missing.
        expect(glass[0]!.glass, body).toBeGreaterThan(0.25);
        expect(glass[0]!.glass, body).toBeLessThan(0.6);
        // Behind it there is a back to every seat.
        for (const q of [deck.helm, ...deck.seats])
          expect(
            parts.some((p) => !p.glass && Math.abs(p.x - q.x) < 0.05 && p.z < q.z && p.z > q.z - 0.5 && p.y + p.h > 0.85),
            body,
          ).toBe(true);
      }
      // It comes off with the roof, to look at whoever is in there.
      if (deck.cabin)
        expect(
          deck.cabin.roof.some((p) => p.glass),
          body,
        ).toBe(true);
    }
  });

  it('is far less work from afar, and as large and as red as from close by', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const corners = (parts: PropPart[], detail: 'balanced' | 'low') => {
      let n = 0;
      buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], mats, { ink: false, detail }).traverse((o) => {
        n += (o as never as { geometry?: { attributes: { position: { count: number } } } }).geometry?.attributes.position.count ?? 0;
      });
      return n;
    };
    const size = (parts: PropPart[]) => [Math.max(...parts.map((p) => p.x + p.w / 2)), Math.max(...parts.map((p) => p.y + p.h)), Math.max(...parts.map((p) => p.z + p.d / 2))]; // prettier-ignore
    for (const body of ['saloon', 'hatch', 'estate', 'van', 'pickup'] as const) {
      const near = carParts(build(body));
      const far = fromAfar(near);
      expect(corners(far, 'low'), body).toBeLessThan(corners(near, 'balanced') * 0.55);
      size(far).forEach((v, i) => expect(Math.abs(v - size(near)[i]!), body).toBeLessThan(0.15));
      expect(
        far.some((p) => p.glass),
        body,
      ).toBe(false);
      expect(
        far.some((p) => p.c === build(body).paint),
        body,
      ).toBe(true);
    }
  });

  it('comes in all sorts at the kerb, painted with the roof over the body', () => {
    expect(new Set(Array.from({ length: 40 }, (_, i) => bodyFor(i / 40))).size).toBeGreaterThanOrEqual(5);
    const parts = buildProp('car', 1.8, 4.1, undefined, 3);
    expect(parts.some((p) => p.top)).toBe(true);
    for (const turns of [0, 1, 2, 3]) {
      const turned = turnParts(parts, turns);
      // What is narrower at the top stays so the same way round.
      for (const [i, p] of turned.entries())
        if (parts[i]!.top) expect(p.top![0] / p.w).toBeCloseTo(turns % 2 ? parts[i]!.top![1] / parts[i]!.d : parts[i]!.top![0] / parts[i]!.w, 6);
      const order = orderFrom(turned, 1, 1);
      expect(order).toHaveLength(parts.length);
    }
  });

  it('climbs to the seat that lies that way, and to none where there is none', () => {
    const deck = carDeck(build('hatch'));
    const beside = deck.seats[0]!;
    expect(beside.x).toBeLessThan(0);
    const behind = seatToward(deck, beside, { x: 0, z: -1 })!;
    expect(behind.x).toBeCloseTo(beside.x);
    expect(behind.z).toBeLessThan(beside.z);
    expect(seatToward(deck, behind, { x: 0, z: -1 })).toBeNull();
    expect(keepOnDeck(deck, { x: 5, z: -9 })).toEqual({ x: deck.seats[1]!.x, z: deck.seats[1]!.z });
  });
});

describe('sitting in a car', () => {
  it('gets in behind the wheel, climbs from seat to seat, and gets out by the nearest door', () => {
    const { game, ctrl, thing } = withCar();
    const deck = thing.spec!.deck!;
    ctrl.goTo(...(Object.values(onDeckToWorld(thing, { x: thing.w / 2 + 0.6, z: 0 })) as [number, number]));
    expect(interactablesNear(game, ctrl).find((i) => i.id === 'vehicle:mine')).toMatchObject({ verb: 'Drive' });
    expect(ctrl.mount(thing.spec!, thing)).toBe(true);
    const ride = ctrl.getRide()!;
    expect(ctrl.getHelm()).toBe(ride);
    const at = () => worldToDeck(ride.state, ctrl.getPlayer());
    expect(at().x).toBeCloseTo(deck.helm.x, 3);
    expect(ctrl.getPlayer()).toMatchObject({ posture: 'sit', rides: { spec: { mode: 'car' } } });
    expect(interactablesNear(game, ctrl).map((i) => i.id)).toEqual(expect.arrayContaining(['deck:ashore', 'deck:leave']));

    // Not while it is moving.
    ride.state.speed = 6;
    ctrl.leaveHelm();
    expect(ctrl.getDeck()).toBeNull();
    expect(ctrl.dismount()).toBe(false);
    ride.state.speed = 0;
    ctrl.leaveHelm();
    expect(at().x).toBeCloseTo(deck.seats[0]!.x, 3);

    // Back over the seats, one at a time however long it is held.
    const back = { moveX: -Math.sin(ride.state.yawRad), moveZ: -Math.cos(ride.state.yawRad) };
    ctrl.step(0.05, back);
    expect(at().z).toBeCloseTo(deck.seats[2]!.z, 3);
    ctrl.step(0.05, back);
    expect(ctrl.getPlayer().posture).toBe('sit');
    expect(at().x).toBeCloseTo(deck.seats[2]!.x, 3);
    expect(Math.hypot(ride.state.x - thing.x, ride.state.z - thing.z)).toBeLessThan(1);

    expect(ctrl.dismount()).toBe(true);
    expect(ctrl.getPlayer().posture).toBe('stand');
    expect(worldToDeck(ride.state, ctrl.getPlayer()).x).toBeLessThan(-0.9);
  });

  it('drives with the movement keys, and is still in the same seat after a reload', () => {
    const { game, ctrl, thing, me } = withCar({ mods: ['cargo-rack'], paint: '#059669' });
    ctrl.mount(thing.spec!, thing);
    setVehicles(game, me, [{ ...vehiclesOf(game, me)[0]!, riding: true }]);
    const from = { ...ctrl.getRide()!.state };
    for (let i = 0; i < 40; i++) ctrl.step(0.05, { throttle: 0.6, steer: 0 });
    expect(Math.hypot(ctrl.getRide()!.state.x - from.x, ctrl.getRide()!.state.z - from.z)).toBeGreaterThan(0.5);
    ctrl.getRide()!.state.speed = 0;
    ctrl.leaveHelm();
    recordWorldPosition(game);
    const again = new WorldController(Game.load(city, JSON.parse(JSON.stringify(game.save()))).game);
    const deck = again.getDeck()!;
    expect(deck.aboard).toMatchObject({ x: deck.deck.seats[0]!.x, z: deck.deck.seats[0]!.z, sits: true });
    expect(again.getPlayer().posture).toBe('sit');
    expect(deck.deck).toBe(rideSpecOf(game, vehiclesOf(game, me)[0]!)!.deck);
  });

  it('gives each kind the game sells a look of its own', () => {
    const { game } = withCar();
    const looks = new Map<string, string>();
    for (const def of vehicleDefs(game)
      .all()
      .filter((d) => d.mode === 'car')) {
      const spec = rideSpecOf(game, { uid: 'x', kind: def.id, at: null })!;
      expect(spec.deck ?? spec.look, def.id).toBeDefined();
      looks.set(def.id, JSON.stringify(spec.look ?? deckParts(spec.deck!)));
    }
    expect(new Set(looks.values()).size).toBeGreaterThanOrEqual(8);
    expect(rideSpecOf(game, { uid: 'x', kind: 'moped', at: null })!.w).toBeLessThan(1);
    expect(rideSpecOf(game, { uid: 'x', kind: 'horse-carriage', at: null })!.deck!.aisle).toBe(true);
  });

  it('puts whoever drives in traffic behind the wheel, with windows to see them through', () => {
    const { game, ctrl } = withCar();
    for (let i = 0; i < 60; i++) ctrl.step(0.1, {});
    const me = ctrl.getPlayer();
    const cars = trafficOf(game.world).cars.filter((c) => c.driverId && Math.hypot(c.x - me.x, c.z - me.z) < DRIVERS_SEEN - 5);
    expect(cars.length).toBeGreaterThan(0);
    const people = new Map(ctrl.getNpcsInRoom().map((n) => [n.id, n]));
    const movers = new Map(ctrl.getStreetMovers().map((m) => [m.id, m]));
    for (const c of cars) {
      const seat = worldToDeck({ ...c, yawRad: c.yaw }, people.get(c.driverId!)!);
      expect(seat.x).toBeGreaterThan(0.2);
      expect(movers.get(`car:${c.id}`)!.model).toMatch(/^driven:/);
    }
    // Whoever is with the player is there, and not in a car going by.
    const mine = cars[0]!.driverId!;
    const here = game.player.location;
    game.emit('move', { who: mine, to: here === 'street' ? 'riverside.flat' : here });
    if (here === 'street') game.emit('move', { who: game.player.id, to: 'riverside.flat' });
    trafficOf(game.world).step(0.1, me, [], 12);
    expect(trafficOf(game.world).cars.some((c) => c.driverId === mine)).toBe(false);
  });
});
