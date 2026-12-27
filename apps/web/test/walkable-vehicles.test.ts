import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, trafficOf } from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { keepOnDeck, onDeckToWorld, sideInTheWay, walkDeck, worldToDeck } from '../src/lib/world/decks';
import { busDeck, camperDeck, hoverShuttleDeck, railCarDeck, stagecoachDeck } from '../src/lib/world/land-decks';
import { availableRides, RIDES } from '../src/lib/world/vehicles';
import { buildTransitStopsForChunk, transitModeForWorld, transitVehiclesForStops } from '../src/lib/world/transit-lines';
import { WorldController } from '../src/lib/world/world-controller';

function makeGame(settingId = 'city') {
  const clashes = new Set(BUNDLED_MODS.find((m) => m.id === settingId)?.conflicts ?? []);
  const wanted = BUNDLED_MODS.filter(
    (m) => m.id === settingId || (!m.tags?.includes('setting') && !clashes.has(m.id) && m.id !== 'ai' && m.id !== 'ai-dialogue'),
  ).map((m) => m.id);
  const { content } = loadMods(BUNDLED_MODS, wanted);
  const scenario = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === settingId) ?? content.scenarios.all()[0]!;
  const game = Game.create(content, scenario.id, {
    seed: 123,
    player: { name: 'Alex', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
  });
  return { content, game };
}

describe('Wave 3: walkable land & rail decks, era transit, NPC drivers', () => {
  it('defines walkable decks with cabins, aisle clearance, seats, and cutaway normals', () => {
    const decks = [
      ['bus', busDeck()],
      ['stagecoach', stagecoachDeck('#5c3a21', true)],
      ['rail-industrial', railCarDeck('industrial')],
      ['rail-steampunk', railCarDeck('steampunk')],
      ['rail-modern', railCarDeck('modern')],
      ['rail-solarpunk', railCarDeck('solarpunk')],
      ['rail-arcane', railCarDeck('arcane')],
      ['camper', camperDeck()],
      ['hover-shuttle', hoverShuttleDeck()],
    ] as const;
    for (const [name, deck] of decks) {
      expect(deck.cabin, `${name} cabin`).toBeDefined();
      expect(deck.aisle, `${name} aisle`).toBe(true);
      expect(deck.helmSits, `${name} helmSits`).toBe(true);
      expect(deck.seats.length, `${name} seats`).toBeGreaterThanOrEqual(3);
      // Walking straight down the central aisle (x=0) stays near x=0 without trapping
      const start = keepOnDeck(deck, { x: 0, z: deck.seats.at(-1)!.z });
      const end = walkDeck(deck, start, { x: 0, z: deck.helm.z - 0.5 });
      expect(end.z, `${name} aisle advance`).toBeGreaterThan(start.z);
      // Looking from +X cuts away +X cabin side and keeps -X cabin side
      const rightSide = deck.cabin!.sides.find((s) => s.nx > 0.5)!;
      const leftSide = deck.cabin!.sides.find((s) => s.nx < -0.5)!;
      expect(sideInTheWay(rightSide, 0, { x: 1, z: 0 })).toBe(true);
      expect(sideInTheWay(leftSide, 0, { x: 1, z: 0 })).toBe(false);
    }
    expect(RIDES.bus?.deck).toBeDefined();
    expect(RIDES.stagecoach?.deck).toBeDefined();
    expect(RIDES.tram?.deck).toBeDefined();
    expect(RIDES.camper?.deck).toBeDefined();
    expect(RIDES['hover-shuttle']?.deck).toBeDefined();
    // Public-transit-only vehicles must never leak into personal availableRides HUD buttons
    const rides = availableRides([
      { key: 't1', to: 'x', mode: 'bus', minutes: 10, cost: 2, enabled: true, reason: null },
      { key: 't2', to: 'x', mode: 'stagecoach', minutes: 10, cost: 2, enabled: true, reason: null },
      { key: 't3', to: 'x', mode: 'bike', minutes: 10, cost: 0, enabled: true, reason: null },
    ]);
    expect(rides.map((r) => r.spec.mode)).toEqual(['bike']);
  });

  it('round-trips deck frame-of-reference coordinates accurately while moving', () => {
    const ride = { x: 120, z: 85, yawRad: Math.PI / 3 };
    const local = { x: 0.25, z: -1.4 };
    const world = onDeckToWorld(ride, local);
    const back = worldToDeck(ride, world);
    expect(back.x).toBeCloseTo(local.x, 5);
    expect(back.z).toBeCloseTo(local.z, 5);
  });

  it('gates public transit mode strictly by era', () => {
    expect(transitModeForWorld(makeGame('city').game.world)).toBe('bus');
    expect(transitModeForWorld(makeGame('stone-hearth').game.world)).toBeNull();
    expect(transitModeForWorld(makeGame('wrenfield').game.world)).toBeNull();
    expect(transitModeForWorld(makeGame('aldermere').game.world)).toBe('stagecoach');
    expect(transitModeForWorld(makeGame('ironbridge').game.world)).toBe('stagecoach');
    expect(transitModeForWorld(makeGame('brassworks').game.world)).toBe('tram');
    expect(transitModeForWorld(makeGame('sunreach').game.world)).toBe('solarpunk-bus');
    expect(transitModeForWorld(makeGame('highspire').game.world)).toBe('aether-tram');
    expect(transitModeForWorld(makeGame('farlight').game.world)).toBe('hover-shuttle');
  });

  it('generates deterministic transit stops and looped vehicles with seated passengers', () => {
    const { game } = makeGame('city');
    const stops = buildTransitStopsForChunk(game.world, 0, 0, 'Downtown');
    expect(stops.length).toBeGreaterThanOrEqual(1);
    const v0 = transitVehiclesForStops(stops, 0, () => 0);
    const vLater = transitVehiclesForStops(stops, 10, () => 0);
    expect(v0[0]!.passengers.length).toBeGreaterThanOrEqual(1);
    expect(v0[0]!.x !== vLater[0]!.x || v0[0]!.z !== vLater[0]!.z || v0[0]!.stoppedAt !== null).toBe(true);
  });

  it('boards transit, walks down aisle in motion, refuses helm theft, and dismounts when stopped', () => {
    const { content, game } = makeGame('city');
    const logLenBefore = game.log.length;
    const ctrl = new WorldController(game);
    expect(ctrl.isOutside).toBe(true);
    const stops = ctrl.getTransitStops(200);
    if (stops.length) {
      // Find a moment when the vehicle is stopped at the stop
      let stopped = null as ReturnType<WorldController['getTransitVehicles']>[number] | null;
      for (let s = 0; s < 40; s++) {
        const match = ctrl.getTransitVehicles(s).find((v) => v.stoppedAt);
        if (match) {
          stopped = match;
          break;
        }
      }
      expect(stopped).not.toBeNull();
      // Step controller clock cleanly into the dwell window if needed
      for (let i = 0; i < 400 && !ctrl.getTransitVehicles().some((v) => v.stoppedAt); i++) {
        ctrl.step(0.1, {});
      }
      const ready = ctrl.getTransitVehicles().find((v) => v.stoppedAt);
      if (ready) {
        expect(ctrl.boardTransit(ready.id)).toBe(true);
        const before = { ...ctrl.getDeck()!.aboard };
        expect(ctrl.getDeck()).not.toBeNull();
        // Walk rearward down the aisle in world coords aligned to the vehicle heading
        const yaw = ctrl.getRide()!.state.yawRad;
        ctrl.step(0.25, { moveX: -Math.sin(yaw), moveZ: -Math.cos(yaw) });
        expect(ctrl.getDeck()!.aboard.z).toBeLessThan(before.z);
        // Sit down in a nearby seat on deck
        ctrl.sitAt(0, 0);
        expect(ctrl.getDeck()!.aboard.sits).toBe(true);
        // Helm theft is refused on public transit
        ctrl.takeHelm();
        expect(ctrl.getRide()?.transitId).toBe(ready.id);
        expect(ctrl.dismount()).toBe(true);
        expect(ctrl.getRide()).toBeNull();
      }
    }
    // Zero game.rng mutation & exact replay parity
    expect(game.log.length).toBe(logLenBefore);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('keeps transit mover hulls and their seated operators/passengers locked to the exact same position', () => {
    const { game } = makeGame('city');
    const ctrl = new WorldController(game);
    for (let i = 0; i < 20; i++) ctrl.step(0.1, {});
    const movers = ctrl.getStreetMovers().filter((m) => m.id.startsWith('transit:'));
    const riders = ctrl.getNpcsInRoom().filter((n) => n.id.startsWith('transit-driver:') || n.id.startsWith('transit-rider:'));
    expect(movers.length).toBeGreaterThan(0);
    expect(riders.length).toBeGreaterThan(0);
    for (const r of riders) {
      const match = movers.find((m) => r.id.includes(m.id.replace('transit:', '')));
      expect(match, `rider ${r.id} has matching mover`).toBeDefined();
      const dist = Math.hypot(r.x - match!.x, r.z - match!.z);
      expect(dist, `rider ${r.id} seated inside ${match!.id}`).toBeLessThan(match!.d / 2 + 0.5);
    }
  });

  it('binds real persistent adult residents to road traffic without mutating game.rng', () => {
    const { content, game } = makeGame('city');
    const traffic = trafficOf(game.world);
    const worldBefore = JSON.stringify(game.world);
    const rngBefore = game.rng.state;
    for (let i = 0; i < 30; i++) traffic.step(0.1, { x: 96, z: 96 }, [], 9);
    expect(game.rng.state).toBe(rngBefore);
    expect(JSON.stringify(game.world)).toBe(worldBefore);
    const bound = traffic.cars.filter((c) => c.driverId);
    expect(bound.length).toBeGreaterThan(0);
    const ids = traffic.activeDriverIds();
    for (const id of ids) {
      const ch = game.world.characters[id];
      expect(ch).toBeDefined();
      expect(ch!.isPlayer).toBeFalsy();
      expect(ch!.age).toBeGreaterThanOrEqual(ADULT_AGE);
    }
    // Unique drivers across active vehicles
    const driverIds = bound.map((c) => c.driverId!);
    expect(new Set(driverIds).size).toBe(driverIds.length);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
