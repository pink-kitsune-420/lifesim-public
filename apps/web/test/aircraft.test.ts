import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { boatOf, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, takeBoat, worldMapChunkDb, worldPositionOf } from '@lifesim/bundled';
import { keepOnDeck, sideInTheWay, walkDeck } from '../src/lib/world/decks';
import { slowest, stepFlight, type Sky, type Stick } from '../src/lib/world/flying';
import { interactablesNear } from '../src/lib/world/interactables';
import { PUBLIC_BOAT } from '../src/lib/world/street-things';
import { RIDES, type RideState } from '../src/lib/world/vehicles';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const load = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const town = load('town');
const DT = 1 / 30;
type Input = Parameters<WorldController['step']>[1];
const { helicopter, plane } = RIDES as Record<'helicopter' | 'plane', (typeof RIDES)[string]>;

const cityGame = () => Game.create(city, 'city.new-in-town', { seed: 3, player });
const run = (c: WorldController, seconds: number, input: Input = {}, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) {
    c.getLooseThings();
    c.step(DT, input);
  }
};
/** At the airfield, aboard one of what is for hire there. */
function goUp(kind: 'helicopter' | 'plane', content = city, scenario = 'city.new-in-town') {
  const game = Game.create(content, scenario, { seed: 3, player });
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const field = Object.values(game.world.places).find((p) => p.kind === 'airfield')!;
  const door = ctrl.getOpenWorld().doorOf(field.id)!;
  ctrl.goTo(door.x, door.z);
  const thing = ctrl.getLooseThings().find((t) => t.spec?.mode === `hired-${kind}`)!;
  expect(thing, `a ${kind} to hire`).toBeDefined();
  ctrl.goTo(thing.x, thing.z + thing.w / 2 + 0.8);
  ctrl.step(DT, {});
  const offer = interactablesNear(game, ctrl).find((i) => i.kind === 'vehicle' && i.target === thing.id);
  expect(offer?.verb).toBe('Go aboard');
  expect(ctrl.mount(thing.spec!, thing)).toBe(true);
  takeBoat(game, game.player.id, thing.id.slice(PUBLIC_BOAT.length));
  recordWorldPosition(game);
  return { game, ctrl, thing };
}
const high = (c: WorldController) => {
  const { state } = c.getRide()!;
  return state.y === undefined ? 0 : state.y - c.groundAt(state.x, state.z);
};

const FLAT: Sky = { move: (x, z) => ({ x, z }), ground: () => 0, top: () => 0, bars: () => null };
const REST: Stick = { throttle: 0, steer: 0, rise: 0, hurry: false, manned: true };
const fly = (s: RideState, spec: typeof plane, stick: Partial<Stick>, seconds: number, sky = FLAT) => {
  let said: string | undefined;
  for (let i = 0; i < seconds * 30; i++) {
    const step = stepFlight(s, spec, { ...REST, ...stick }, DT, sky);
    s = step.state;
    said = step.notice ?? said;
  }
  return { s, said };
};
const still: RideState = { x: 0, z: 0, yawRad: 0, speed: 0 };

describe('flying', () => {
  it('lifts a helicopter straight up once its blades are up to speed, and holds it there', () => {
    expect(fly(still, helicopter, { rise: 1 }, 0.8).s.y).toBeUndefined();
    const { s } = fly(still, helicopter, { rise: 1 }, 5);
    expect(s.y).toBeGreaterThan(8);
    expect(Math.hypot(s.x, s.z)).toBeLessThan(0.01);
    const hung = fly(s, helicopter, {}, 6).s;
    expect(hung.y! - s.y!).toBeLessThan(3);
    expect(Math.abs(fly(hung, helicopter, {}, 4).s.y! - hung.y!)).toBeLessThan(0.1);
    const down = fly(hung, helicopter, { rise: -1 }, 12).s;
    expect(down.y).toBeUndefined();
  });
  it('needs a run to get a plane off the ground, and keeps it moving in the air', () => {
    const taxi = fly(still, plane, { throttle: 0.4 }, 6).s;
    expect(taxi.y).toBeUndefined();
    const { s } = fly(still, plane, { rise: 1 }, 7);
    expect(s.y).toBeGreaterThan(4);
    // Nothing the pilot does stops it up there.
    const slow = fly(s, plane, { throttle: -1 }, 20).s;
    expect(slow.speed).toBeCloseTo(slowest(plane), 1);
    expect(slow.y).toBeDefined();
    const down = fly(slow, plane, { rise: -1 }, 20).s;
    expect(down.y).toBeUndefined();
    expect(fly(down, plane, { rise: -1 }, 6).s.speed).toBeCloseTo(0, 1);
    // A runway's worth, no more.
    let run: RideState = still;
    while (run.y === undefined) run = stepFlight(run, plane, { ...REST, rise: 1 }, DT, FLAT).state;
    expect(run.z).toBeLessThan(60);
  });
  it('goes over what is ahead of it, and says so when it can not come down', () => {
    const wall: Sky = { ...FLAT, top: (_x, z) => (z > 60 && z < 80 ? 18 : 0) };
    for (const spec of [helicopter, plane]) {
      let s: RideState = { ...still, y: 6, speed: 11, spin: 1 };
      while (s.z < 100) {
        s = stepFlight(s, spec, { ...REST, throttle: 1 }, DT, wall).state;
        if (s.z > 60 && s.z < 80) expect(s.y, `${spec.mode} at ${s.z}`).toBeGreaterThan(18);
      }
    }
    const sea: Sky = { ...FLAT, bars: () => 'Not on the water.' };
    const { s, said } = fly({ ...still, y: 9, spin: 1 }, helicopter, { rise: -1 }, 10, sea);
    expect(said).toBe('Not on the water.');
    expect(s.y).toBeGreaterThan(1);
  });
  it('never goes higher than it can', () => {
    for (const spec of [helicopter, plane]) expect(fly(still, spec, { rise: 1, throttle: 1 }, 40).s.y).toBeLessThanOrEqual(spec.air!.ceiling + 0.1);
  });
});

describe('a cabin', () => {
  it('has controls and seats that can be reached from one end to the other', () => {
    for (const { deck } of [helicopter, plane]) {
      const at = keepOnDeck(deck!, deck!.helm);
      expect(Math.hypot(at.x - deck!.helm.x, at.z - deck!.helm.z)).toBeLessThan(0.2);
      let p = keepOnDeck(deck!, { x: 0, z: deck!.sides[0]![0] + 1.2 });
      for (let i = 0; i < 160; i++) p = walkDeck(deck!, p, { x: p.x * 0.8, z: p.z + 0.05 });
      expect(p.z).toBeGreaterThan(deck!.helm.z - 0.1);
      for (const seat of deck!.seats) {
        const by = keepOnDeck(deck!, seat);
        expect(Math.hypot(by.x - seat.x, by.z - seat.z)).toBeLessThan(0.35);
      }
    }
  });
  it('opens toward whoever looks in, and only there', () => {
    const off = (yaw: number) => helicopter.deck!.cabin!.sides.filter((s) => sideInTheWay(s, yaw, { x: 0, z: 1 }));
    expect(off(Math.PI / 2)).toHaveLength(1);
    expect(off(Math.PI / 2)[0]!.nx).toBe(-1);
    expect(off(0)[0]!.nz).toBe(1);
  });
});

describe('an airfield', () => {
  it('lies on level ground of its own, clear of the town', () => {
    for (const [content, scenario] of [[city, 'city.new-in-town'], [town, 'town.cottage']] as const) {
      const g = Game.create(content, scenario, { seed: 3, player });
      const { fields, cities } = worldMapChunkDb.layout(g.world);
      expect([...fields]).toHaveLength(1);
      const [id, at] = [...fields][0]!;
      expect([...cities.values()].some((c) => c.cx === at.cx && c.cy === at.cy)).toBe(false);
      const ctrl = new WorldController(g);
      ctrl.stepOutside();
      const open = ctrl.getOpenWorld();
      const door = open.doorOf(id)!;
      expect(open.blocked(door.x, door.z, 0.3)).toBe(false);
      const [x0, z0] = [at.cx * 192, at.cy * 192];
      for (let i = 0; i < 40; i++) {
        const [x, z] = [x0 + 8 + i * 4.4, z0 + 82 * 0.375];
        expect(open.groundAt(x, z)).toBe(0);
        expect(open.blocked(x, z, 2), `runway at ${x}`).toBe(false);
      }
    }
  }); // prettier-ignore
  it('keeps its tile when the town is saved, and nothing in town moves for it', () => {
    const g = cityGame();
    const before = [...worldMapChunkDb.layout(g.world).places];
    const ctrl = new WorldController(g);
    ctrl.stepOutside();
    recordWorldPosition(g);
    const again = Game.load(city, structuredClone(g.save())).game;
    expect([...worldMapChunkDb.layout(again.world).places].sort()).toEqual(before.sort());
  });
});

describe('an aircraft in the world', () => {
  it('takes off, is walked about in on its way, and lands where there is room', () => {
    const { ctrl } = goUp('helicopter');
    ctrl.takeHelm();
    expect(ctrl.getPlayer().posture).toBe('sit');
    run(ctrl, 8, { rise: 1 }, () => high(ctrl) > 14);
    expect(high(ctrl)).toBeGreaterThan(14);
    run(ctrl, 3, { moveX: 1, moveZ: 0 });
    ctrl.leaveHelm();
    expect(ctrl.cruising).toBe(true);
    const { x } = ctrl.getRide()!.state;
    const from = { ...ctrl.getDeck()!.aboard };
    run(ctrl, 2, { moveX: -1, moveZ: 0 });
    // Walking toward the tail while she flies the other way.
    expect(ctrl.getRide()!.state.x - x).toBeGreaterThan(8);
    expect(ctrl.getDeck()!.aboard.z).toBeLessThan(from.z - 0.8);
    const me = ctrl.getPlayer();
    expect(me.y).toBeCloseTo(ctrl.getRide()!.state.y! + helicopter.deck!.y, 5);
    expect(ctrl.dismount()).toBe(false);
    expect(ctrl.takeNotice()).toMatch(/down first/);
    ctrl.setCruise(false);
    run(ctrl, 6);
    ctrl.takeHelm();
    // Clear of whatever stands on the apron: over to the runway.
    run(ctrl, 6, { moveX: 0, moveZ: -1 }, () => ctrl.getRide()!.state.z < -155);
    run(ctrl, 2);
    run(ctrl, 25, { rise: -1 }, () => !ctrl.airborne);
    expect(ctrl.airborne, String(ctrl.takeNotice())).toBe(false);
    run(ctrl, 1);
    expect(ctrl.dismount()).toBe(true);
    expect(ctrl.getPlayer().posture).toBe('stand');
    const me2 = ctrl.getPlayer();
    expect(ctrl.getOpenWorld().blocked(me2.x, me2.z, 0.3)).toBe(false);
  });
  it('of your own waits on the apron, clear of the ones for hire, and stays where you leave it', () => {
    const { game, ctrl } = goUp('helicopter');
    ctrl.dismount();
    const field = Object.values(game.world.places).find((p) => p.kind === 'airfield')!;
    game.setFlag(game.player.id, 'vehicles', [{ uid: 'mine', kind: 'light-plane', at: field.id }] as never);
    const things = ctrl.getLooseThings();
    const mine = things.find((t) => t.id === 'mine')!;
    expect(mine.spec?.mode).toBe('plane');
    for (const t of things) if (t.spec?.air && t !== mine) expect(Math.hypot(t.x - mine.x, t.z - mine.z)).toBeGreaterThan(8);
    ctrl.goTo(mine.x, mine.z + 2.2);
    expect(ctrl.mount(mine.spec!, mine)).toBe(true);
    ctrl.takeHelm();
    run(ctrl, 25, { rise: 1, moveX: 1, moveZ: 0 }, () => high(ctrl) > 5);
    expect(high(ctrl)).toBeGreaterThan(5);
  });
  it('flies itself round in circles when nobody has the controls of a plane', () => {
    const { ctrl } = goUp('plane');
    ctrl.takeHelm();
    run(ctrl, 25, { rise: 1, moveX: 1, moveZ: 0 }, () => high(ctrl) > 25);
    expect(high(ctrl)).toBeGreaterThan(25);
    ctrl.leaveHelm();
    ctrl.setCruise(false);
    const { x, z } = ctrl.getRide()!.state;
    let far = 0;
    for (let i = 0; i < 60; i++) {
      run(ctrl, 1);
      far = Math.max(far, Math.hypot(ctrl.getRide()!.state.x - x, ctrl.getRide()!.state.z - z));
    }
    expect(ctrl.getRide()!.state.speed).toBeGreaterThan(10);
    expect(ctrl.airborne).toBe(true);
    expect(far).toBeGreaterThan(20);
    expect(far).toBeLessThan(140);
  });
  it('is saved in the air, with whoever is about in it', () => {
    const { game, ctrl } = goUp('plane');
    ctrl.takeHelm();
    run(ctrl, 25, { rise: 1, moveX: 1, moveZ: 0 }, () => high(ctrl) > 20);
    ctrl.leaveHelm();
    run(ctrl, 1, { moveX: -1, moveZ: 0 });
    recordWorldPosition(game);
    const saved = worldPositionOf(game.world)!;
    expect(saved.up).toBeGreaterThan(18);
    expect(saved.aboard).toBeDefined();
    const again = Game.load(city, structuredClone(game.save())).game;
    const next = new WorldController(again);
    expect(next.airborne).toBe(true);
    expect(high(next)).toBeCloseTo(high(ctrl), 0);
    expect(next.getDeck()!.aboard.z).toBeCloseTo(ctrl.getDeck()!.aboard.z, 1);
    expect(boatOf(again, again.player.id)).toBeTruthy();
    // And it goes on by itself.
    const { x } = next.getRide()!.state;
    run(next, 2);
    expect(Math.abs(next.getRide()!.state.x - x)).toBeGreaterThan(10);
  });
  it('goes along with somebody else at the controls, and sets a guest down if they vanish', () => {
    const { ctrl } = goUp('helicopter');
    ctrl.dismount();
    const { x, z } = ctrl.getPlayer();
    const state = { x: x + 1.5, z, yawRad: 0, speed: 0, spin: 1 };
    const theirs = (y?: number) => [
      { id: 'p2', name: 'Robin', spec: RIDES['hired-helicopter']!, state: { ...state, ...(y ? { y } : {}) }, open: true },
    ];
    ctrl.setOthersRides(theirs());
    expect(ctrl.joinRide('p2')).toBe(true);
    ctrl.setOthersRides(theirs(22));
    ctrl.step(DT, {});
    expect(ctrl.getPlayer().y).toBeCloseTo(22 + helicopter.deck!.y, 5);
    ctrl.setOthersRides([]);
    expect(ctrl.getRide()).toBeNull();
    const me = ctrl.getPlayer();
    expect(me.y).toBeCloseTo(ctrl.groundAt(me.x, me.z), 1);
  });
});
