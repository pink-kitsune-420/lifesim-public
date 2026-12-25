import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  comeDown,
  DEFAULT_MODS,
  leaveForSpace,
  modsForSetting,
  OPEN_SPACE,
  portsOf,
  SKIFF,
  spaceOf,
  takeBoat,
  worldMapChunkDb,
  worldPositionOf,
} from '@lifesim/bundled';
import { keepOnDeck, walkDeck } from '../src/lib/world/decks';
import { stepDrift, type Around, type Stick } from '../src/lib/world/flying';
import { interactablesNear } from '../src/lib/world/interactables';
import { spaceAround } from '../src/lib/world/space-around';
import { PUBLIC_BOAT } from '../src/lib/world/street-things';
import { RIDES, type RideState } from '../src/lib/world/vehicles';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const DT = 1 / 30;
const skiff = RIDES[SKIFF]!;
type Input = Parameters<WorldController['step']>[1];
const run = (c: WorldController, seconds: number, input: Input = {}, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) {
    c.getLooseThings();
    c.step(DT, input);
  }
};
const REST: Stick = { throttle: 0, steer: 0, rise: 0, hurry: false, manned: true };
const EMPTY: Around = { touch: () => null, middle: { x: 0, z: 0 }, reach: 200, low: 6, high: 86 };
const drift = (s: RideState, stick: Partial<Stick>, seconds: number, around = EMPTY) => {
  let bump = 0;
  for (let i = 0; i < seconds * 30; i++) {
    const step = stepDrift(s, skiff, { ...REST, ...stick }, DT, around);
    s = step.state;
    bump = Math.max(bump, step.bump ?? 0);
  }
  return { s, bump };
};
const still: RideState = { x: 0, y: 40, z: 0, yawRad: 0, speed: 0 };

/** On the station's pad, aboard one of what is for hire there. */
function board() {
  const game = Game.create(content, 'farlight.marigold', { seed: 3, player });
  game.emit('stats.set', { who: game.player.id, values: { money: 5000 } });
  game.emit('move', { who: game.player.id, to: 'docks.office' });
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const at = worldMapChunkDb.districtWorldCoords(game.world, 'docks')!;
  const pads = ctrl.getOpenWorld().chunk(at.cx, at.cy).moorings;
  expect(pads.map((m) => m.what)).toEqual(['skiff', 'skiff']);
  ctrl.goTo(pads[0]!.x, pads[0]!.z + 4.5);
  const thing = ctrl.getLooseThings().find((t) => t.id === `${PUBLIC_BOAT}${pads[0]!.id}`)!;
  expect(thing.spec?.mode).toBe(SKIFF);
  // Whoever walks up to it can get in, with nothing learned or bought first.
  ctrl.goTo(thing.x + thing.w / 2 + 1.7, thing.z);
  ctrl.step(DT, {});
  expect(interactablesNear(game, ctrl).find((i) => i.target === thing.id)).toMatchObject({ verb: 'Go aboard', blocked: null });
  expect(ctrl.mount(thing.spec!, thing)).toBe(true);
  takeBoat(game, game.player.id, pads[0]!.id);
  recordWorldPosition(game);
  if (!ctrl.getHelm()) ctrl.takeHelm();
  return { game, ctrl, pad: pads[0]! };
}
const offers = (game: Game, ctrl: WorldController) => interactablesNear(game, ctrl).map((i) => i.id);
function toSpace(at = board()) {
  const { game, ctrl } = at;
  run(ctrl, 30, { rise: 1 }, () => ctrl.canLeaveAir);
  expect(offers(game, ctrl)).toContain('deck:space');
  expect(leaveForSpace(game, game.player.id)).toBeNull();
  ctrl.enterSpace();
  recordWorldPosition(game);
  run(ctrl, 0.2);
  return at;
}

describe('where there is no air', () => {
  it('goes on the way it was going, whichever way it faces', () => {
    const { s } = drift(still, { throttle: 1 }, 1);
    expect(s.speed).toBeGreaterThan(5);
    const on = drift(s, {}, 4).s;
    expect(on.z - s.z).toBeCloseTo(s.speed * 4, 0);
    const turned = drift(s, { steer: 1 }, 1.2).s;
    expect(Math.abs(turned.yawRad)).toBeGreaterThan(1);
    // Sideways now, and just as fast, the same way.
    expect(Math.hypot(turned.speed, turned.slide!)).toBeCloseTo(s.speed, 3);
    expect(turned.x).toBeCloseTo(0, 3);
    const stopped = drift(turned, { still: true }, 3).s;
    expect(Math.hypot(stopped.speed, stopped.slide!, stopped.vy!)).toBeLessThan(0.05);
  });
  it('has a top speed, and an edge it does not go over', () => {
    const { s } = drift(still, { throttle: 1, rise: 1 }, 60);
    expect(Math.hypot(s.speed, s.slide!, s.vy!)).toBeLessThanOrEqual(skiff.topSpeed + 0.01);
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(200.01);
    expect(s.y).toBeLessThanOrEqual(86);
  });
  it('bounces off what it runs into, slower', () => {
    const wall: Around = { ...EMPTY, touch: (_x, _y, z) => (z > 30 ? { x: 0, y: 0, z: -1, deep: z - 30 } : null) };
    const { s, bump } = drift({ ...still, speed: 10 }, {}, 5, wall);
    expect(bump).toBeCloseTo(10, 0);
    expect(s.z).toBeLessThan(30);
    expect(s.speed).toBeLessThan(0);
    expect(Math.abs(s.speed)).toBeLessThan(5);
  });
});

describe('a skiff', () => {
  it('can be walked through from the back to the controls', () => {
    const deck = skiff.deck!;
    let p = keepOnDeck(deck, { x: 0, z: deck.sides[0]![0] + 1.3 });
    for (let i = 0; i < 160; i++) p = walkDeck(deck, p, { x: p.x * 0.8, z: p.z + 0.05 });
    expect(p.z).toBeGreaterThan(deck.helm.z - 0.15);
    for (const seat of deck.seats) {
      const by = keepOnDeck(deck, seat);
      expect(Math.hypot(by.x - seat.x, by.z - seat.z)).toBeLessThan(0.4);
    }
  });

  it('goes up off its pad, out over the edge of the station, and is not put back by it', () => {
    const { ctrl } = board();
    run(ctrl, 8, { rise: 1 });
    expect(ctrl.airborne).toBe(true);
    const from = { ...ctrl.getRide()!.state };
    run(ctrl, 40, { moveX: 0, moveZ: 1 }, () => ctrl.getOpenWorld().isVoid(ctrl.getRide()!.state.x, ctrl.getRide()!.state.z));
    const { x, z } = ctrl.getRide()!.state;
    expect(ctrl.getOpenWorld().isVoid(x, z), `${from.x},${from.z} to ${x},${z}`).toBe(true);
    // It is the ship that is out there, not them.
    expect(ctrl.weightless).toBe(false);
    run(ctrl, 2);
    expect(ctrl.getRide()).not.toBeNull();
  });

  it('leaves the air for open space, and comes down on another pad', () => {
    const { game, ctrl } = toSpace();
    expect(ctrl.space).toMatchObject({ near: 'farlight' });
    expect(ctrl.lostInSpace).toBe(false);
    const things = ctrl.getLooseThings().filter((t) => t.kind === 'adrift');
    expect(things.length).toBeGreaterThan(20);
    expect(things.some((t) => t.id === 'station')).toBe(true);
    expect(offers(game, ctrl)).toEqual(expect.arrayContaining(['deck:leave', 'deck:down', 'deck:course:oriel', 'deck:course:nacre']));
    // Under way it flies itself, and nothing is near.
    expect(game.perform('spacecraft.skiff-course||oriel').ok).toBe(true);
    ctrl.syncFromGame();
    run(ctrl, 1);
    const at = { ...ctrl.getRide()!.state };
    run(ctrl, 3, { moveX: 0, moveZ: 1, rise: 1 });
    expect(Math.hypot(ctrl.getRide()!.state.x - at.x, ctrl.getRide()!.state.z - at.z)).toBeLessThan(20);
    expect(ctrl.getLooseThings().filter((t) => t.kind === 'adrift')).toHaveLength(0);
    expect(offers(game, ctrl)).toContain('deck:wait');
    game.perform('spacecraft.skiff-wait||');
    expect(spaceOf(game.world, game.player.id)!.near).toBe('oriel');
    ctrl.leaveSpace(comeDown(game, game.player.id)!);
    recordWorldPosition(game);
    expect(ctrl.airborne).toBe(true);
    run(ctrl, 40, { rise: -1 }, () => !ctrl.airborne);
    expect(ctrl.airborne).toBe(false);
    expect(game.player.location).toBe('landing.hut');
    expect(ctrl.getRide()?.spec.mode).toBe(SKIFF);
    run(ctrl, 2);
    expect(ctrl.dismount()).toBe(true);
    recordWorldPosition(game);
    // Left a whole world from where it belongs, and still there to be seen.
    ctrl.step(DT, {});
    const { x, z } = ctrl.getPlayer();
    const left = ctrl.getLooseThings().filter((t) => t.spec?.mode === SKIFF && Math.hypot(t.x - x, t.z - z) < 6);
    expect(left).toHaveLength(1);
    expect(left[0]!.id).toContain('skiff-46');
  });

  it('is still out there after a save, with whoever is in it', () => {
    const { game, ctrl } = toSpace();
    run(ctrl, 1.5, { moveX: 0, moveZ: 1 });
    recordWorldPosition(game);
    expect(worldPositionOf(game.world)).toMatchObject({ place: OPEN_SPACE, ride: SKIFF, sealed: true });
    const again = Game.load(content, structuredClone(game.save())).game;
    const back = new WorldController(again);
    expect(back.lostInSpace).toBe(false);
    const [a, b] = [ctrl.getRide()!.state, back.getRide()!.state];
    expect(Math.hypot(a.x - b.x, a.y! - b.y!, a.z - b.z)).toBeLessThan(0.1);
    run(back, 1);
    expect(back.space?.near).toBe('farlight');
  });

  it('can bring in what has drifted by, from the controls', () => {
    const { game, ctrl } = toSpace();
    for (let day = 0; day < 40 && !ctrl.getOutThere().length; day++) game.advance(1440);
    const [found] = ctrl.getOutThere();
    expect(found?.kind).toBe('drifter');
    ctrl.goBeside(found!.id);
    run(ctrl, 0.1);
    game.emit('stats.set', { who: game.player.id, values: { 'need.energy': 80 } });
    const offer = interactablesNear(game, ctrl).find((i) => i.kind === 'adrift');
    expect(offer).toMatchObject({ blocked: null, target: 'spacecraft.salvage||' });
    ctrl.noteBeside(offer!.beside!);
    recordWorldPosition(game);
    expect(game.perform(offer!.target!).ok).toBe(true);
    expect(ctrl.getOutThere()).toHaveLength(0);
  });

  it('knows when somebody is out there with nothing round them', () => {
    const { game } = toSpace();
    const save = structuredClone(game.save());
    const again = Game.load(content, save).game;
    again.emit('world.position', null as never);
    expect(new WorldController(again).lostInSpace).toBe(true);
  });

  it('keeps clear of what floats out there, which is the same for everybody', () => {
    const { game, ctrl } = toSpace();
    for (const port of portsOf(game)) {
      const near = { near: port.id, over: port.id };
      const [a, b] = [spaceAround(game.world, port, near)!, spaceAround(game.world, port, near)!];
      expect(a.things.map((t) => t.key)).toEqual(b.things.map((t) => t.key));
      // Room to come out in.
      expect(a.touch(a.middle.x, 40, a.middle.z)).toBeNull();
      const rock = a.things.find((t) => t.id.startsWith('rock'))!;
      expect(a.touch(rock.x, rock.y + rock.h / 2 - 1.7, rock.z)).not.toBeNull();
    }
    const station = ctrl.getLooseThings().find((t) => t.id === 'station')!;
    const { state } = ctrl.getRide()!;
    ctrl.getRide()!.state = { ...state, x: station.x, z: station.z - 40, y: station.y + 7, yawRad: 0, speed: 20, slide: 0, vy: 0 };
    run(ctrl, 4);
    expect(ctrl.getRide()!.state.z).toBeLessThan(station.z - 15);
    expect(ctrl.takeNotice()).toMatch(/loud|bump/i);
  });
});
