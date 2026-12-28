import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, horseDrawn, modsForSetting, setVehicles, settingScenarios, trafficOf } from '@lifesim/bundled';
import { animalShape, STILL } from '../src/lib/world/animal-body';
import { caravanVehicleParts, CARAVAN_TEAM } from '../src/lib/world/caravan-props';
import { onDeckToWorld, worldToDeck } from '../src/lib/world/decks';
import { interactablesNear } from '../src/lib/world/interactables';
import { stagecoachDeck } from '../src/lib/world/land-decks';
import { teamsWithLand } from '../src/lib/world/street-movers-3d';
import { cargoVehicleParts } from '../src/lib/world/work-decks';
import { harness, teamCoat, teamReach, Teams, type Pulled, type Team } from '../src/lib/world/teams';
import { CART_RIDE, RIDES, teamOf } from '../src/lib/world/vehicles';
import { WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const contentOf = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const town = contentOf('ironbridge');
function start(vehicle?: object) {
  const game = Game.create(town, settingScenarios(town, 'ironbridge')[0]!.id, { seed: 11, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  if (vehicle) setVehicles(game, game.player.id, [{ uid: 'coach', kind: 'horse-carriage', at: game.player.location, ...vehicle }]);
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  return { game, ctrl };
}
const single = stagecoachDeck().team!;
const pair = stagecoachDeck('#5c3a21', true).team!;
const level = () => 0;
const TEAMS: [string, Team][] = [
  ['coach', single],
  ['omnibus', pair],
  ['cart', teamOf(CART_RIDE)!],
  ['ox cart', teamOf(RIDES['ox-cart']!)!],
  ['caravan', CARAVAN_TEAM],
];

describe('animals in harness', () => {
  it('stand clear in front of what they pull, and side by side in a pair', () => {
    for (const [name, team] of TEAMS) {
      const at = { id: name, x: 10, z: 20, yawRad: 0.7, speed: 0, team };
      const teams = new Teams();
      teams.step(0.05, [at]);
      const seen = teams.list([at], level);
      expect(seen, name).toHaveLength(team.at.length);
      for (const a of seen) {
        const local = worldToDeck(at, a);
        // Its hindquarters are ahead of the shafts' end.
        expect(local.z - 1, name).toBeGreaterThan(team.pin.z);
        expect(a.pulls).toBe(name);
        for (const t of a.shape.tubes) for (const p of t.pts) for (const n of p) expect(Number.isFinite(n), name).toBe(true);
      }
      if (seen.length === 2) expect(Math.hypot(seen[0]!.x - seen[1]!.x, seen[0]!.z - seen[1]!.z), name).toBeGreaterThan(0.75);
    }
  });

  it('keep the same number of parts whatever they do, so nothing has to be built again', () => {
    for (const [name, team] of TEAMS) {
      const tubes = (pace: number, stride: number, lead: number) =>
        harness(animalShape(team.body, teamCoat(team.body, 'a'), { ...STILL, pace, stride }), team, 0, lead)
          .tubes.map((t) => t.pts.length)
          .join();
      expect(tubes(2, 0.4, 0.5), name).toBe(tubes(0, 0, 0));
    }
  });

  it('step as far as they go, stand when it stands, and turn ahead of it', () => {
    const teams = new Teams();
    const at: Pulled = { id: 'a', x: 0, z: 0, yawRad: 0, speed: 2, team: pair };
    const legs = () => JSON.stringify(teams.list([at], level)[0]!.shape.tubes.slice(0, 8));
    const go = (speed: number, bend: number, n = 40) => {
      for (let i = 0; i < n; i++) {
        at.speed = speed;
        at.yawRad += bend * 0.05;
        at.x += Math.sin(at.yawRad) * speed * 0.05;
        at.z += Math.cos(at.yawRad) * speed * 0.05;
        teams.step(0.05, [at]);
      }
      return teams.list([at], level)[0]!;
    };
    expect(go(2, 0).yawRad).toBeCloseTo(0, 3);
    const walking = legs();
    go(2, 0, 3);
    expect(legs()).not.toBe(walking);
    const left = go(2, 0.4);
    expect(left.yawRad - at.yawRad).toBeGreaterThan(0.15);
    const right = go(2, -0.4, 80);
    expect(right.yawRad - at.yawRad).toBeLessThan(-0.15);
    expect(Math.abs(right.yawRad - at.yawRad)).toBeLessThanOrEqual(0.551);
    const still = go(0, 0, 120);
    expect(still.yawRad).toBeCloseTo(at.yawRad, 2);
  });

  it('replace every block animal there was', () => {
    // The vehicles end where the shafts begin.
    const reach = (parts: { z: number; d: number }[]) => Math.max(...parts.map((p) => p.z + p.d / 2));
    expect(reach(stagecoachDeck().hull)).toBeLessThan(single.pin.z + 0.3);
    expect(reach(caravanVehicleParts('medieval'))).toBeLessThanOrEqual(CARAVAN_TEAM.pin.z + 0.1);
    expect(reach(cargoVehicleParts('ox-cart'))).toBeLessThan(teamOf(RIDES['ox-cart']!)!.pin.z + 0.2);
  });

  it('are left out where no ground is drawn, unlike animals of their own', () => {
    const list = [
      { x: 1, z: 0, pulls: 'a' },
      { x: 9, z: 0, pulls: 'b' },
      { x: 9, z: 0 },
    ];
    expect(teamsWithLand(list, (x) => x < 5)).toEqual([list[0], list[2]]);
  });
});

describe('horses on the street', () => {
  it('pull the carriages of a steam town, with the driver up on the box', () => {
    const { game, ctrl } = start();
    for (let i = 0; i < 80; i++) ctrl.step(0.1, {});
    const me = ctrl.getPlayer();
    const cars = trafficOf(game.world).cars.filter((c) => horseDrawn('steam-carriage', c.look) && Math.hypot(c.x - me.x, c.z - me.z) < 70);
    expect(cars.length).toBeGreaterThan(0);
    const animals = ctrl.getAnimals();
    const movers = ctrl.getStreetMovers();
    const people = ctrl.getNpcsInRoom();
    for (const c of cars) {
      const coach = movers.find((m) => m.id === `car:${c.id}`)!;
      const horse = animals.find((a) => a.pulls === `car:${c.id}`)!;
      expect(worldToDeck(coach, horse).z).toBeGreaterThan(2.5);
      // The road counts the two as one, and has them both inside it.
      const road = { x: c.x, z: c.z, yawRad: c.yaw };
      expect(worldToDeck(road, horse).z + 0.88).toBeLessThanOrEqual(c.d / 2 + 0.05);
      expect(worldToDeck(road, coach).z - 1.85).toBeGreaterThanOrEqual(-c.d / 2 - 0.05);
      const driver = people.find((p) => p.id === c.driverId);
      if (driver) {
        expect(worldToDeck(coach, driver).z).toBeGreaterThan(1);
        expect(driver.y - coach.y).toBeGreaterThan(1);
      }
    }
  });

  it('are driven from the box, and stop at a wall before the coach does', () => {
    const { game, ctrl } = start({});
    const thing = ctrl.getLooseThings().find((t) => t.id === 'coach')!;
    const parked = ctrl.getAnimals().find((a) => a.pulls === 'coach')!;
    expect(worldToDeck(thing, parked).z).toBeGreaterThan(2.5);
    const log = game.log.length;
    expect(ctrl.mount(thing.spec!, thing)).toBe(true);
    // Straight up on the box, reins in hand.
    expect(ctrl.getHelm()).not.toBeNull();
    expect(ctrl.getPlayer().posture).toBe('sit');
    expect(interactablesNear(game, ctrl).find((i) => i.id === 'deck:leave')?.verb).toBe('Put down the reins');
    const ride = ctrl.getRide()!;
    const horse = () => ctrl.getAnimals().find((a) => a.pulls === 'mine')!;
    // The same horse as before.
    expect(horse().shape.tubes[0]!.c).toBe(parked.shape.tubes[0]!.c);
    const open = ctrl.getOpenWorld();
    const far = teamReach(ride.spec.team!);
    const nose = () => onDeckToWorld(ride.state, { x: 0, z: far });
    for (const steer of [0, 0.7, -0.7, 1]) {
      for (let i = 0; i < 120; i++) {
        const before = open.blocked(nose().x, nose().z, 0.3);
        ctrl.step(0.05, { throttle: 1, steer });
        if (!before) expect(open.blocked(nose().x, nose().z, 0.3)).toBe(false);
      }
    }
    expect(horse().shape).toBeDefined();
    expect(game.log.length - log).toBeLessThan(60);
    // Down off the box and about inside.
    ride.state.speed = 0;
    ctrl.leaveHelm();
    expect(ctrl.getDeck()).not.toBeNull();
    ctrl.step(0.3, {});
    expect(interactablesNear(game, ctrl).find((i) => i.id === 'deck:helm')).toMatchObject({ label: 'The reins', verb: 'Take them' });
  });

  it('are in the way of whoever walks into them', () => {
    const teams = new Teams();
    const at: Pulled = { id: 'a', x: 0, z: 0, yawRad: 0, speed: 0, team: single };
    teams.step(0.05, [at]);
    const [horse] = teams.list([at], level);
    const aside = teams.besides(horse!.x + 0.1, horse!.z)!;
    expect(Math.abs(aside.x - horse!.x)).toBeGreaterThan(0.5);
    expect(teams.besides(horse!.x + 3, horse!.z)).toBeNull();
    expect(teams.bodies()).toHaveLength(1);
    // What is in the traffic has its room there already.
    teams.step(0.05, [{ ...at, road: true }]);
    expect(teams.bodies()).toHaveLength(0);
  });
});
