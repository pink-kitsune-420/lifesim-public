import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { boatOf, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, takeBoat, worldPositionOf } from '@lifesim/bundled';
import { halfAt, keepOnDeck, onDeckToWorld, walkDeck, worldToDeck } from '../src/lib/world/decks';
import { interactablesNear } from '../src/lib/world/interactables';
import { PUBLIC_BOAT } from '../src/lib/world/street-things';
import { RIDES } from '../src/lib/world/vehicles';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const load = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const town = load('town');
const DT = 1 / 30;
type Input = Parameters<WorldController['step']>[1];
const run = (c: WorldController, seconds: number, input: Input = {}, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) c.step(DT, input);
};

/** On the jetty by the big boat, and then on it. */
function aboard() {
  const game = Game.create(town, 'town.cottage', { seed: 3, player });
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const { x, z } = ctrl.getPlayer();
  const [boat] = ctrl
    .getOpenWorld()
    .near(x, z, 700)
    .flatMap((c) => c.moorings.filter((m) => m.what === 'big-boat'))
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  expect(boat, 'a boat with a deck somewhere near town').toBeDefined();
  const pier = ctrl
    .getOpenWorld()
    .chunkAt(boat!.x, boat!.z)
    .piers.sort((a, b) => Math.abs(a.x - boat!.x) - Math.abs(b.x - boat!.x))[0]!;
  ctrl.goTo(pier.x, pier.z + pier.d / 2 - 0.8);
  ctrl.step(DT, {});
  const thing = ctrl.getLooseThings().find((t) => t.id === `${PUBLIC_BOAT}${boat!.id}`)!;
  return { game, ctrl, thing, boat: boat!, pier };
}
function goAboard() {
  const at = aboard();
  const offer = interactablesNear(at.game, at.ctrl).find((i) => i.kind === 'vehicle' && i.target === at.thing.id);
  expect(offer?.verb).toBe('Go aboard');
  expect(at.ctrl.mount(at.thing.spec!, at.thing)).toBe(true);
  takeBoat(at.game, at.game.player.id, at.boat.id);
  recordWorldPosition(at.game);
  return at;
}

describe('a deck', () => {
  const { launch, cog } = RIDES as { launch: (typeof RIDES)[string]; cog: (typeof RIDES)[string] };
  it('has a wheel and seats that can be got to, all round what stands on it', () => {
    for (const { deck } of [launch, cog]) {
      const at = keepOnDeck(deck!, deck!.helm);
      expect(Math.hypot(at.x - deck!.helm.x, at.z - deck!.helm.z)).toBeLessThan(0.02);
      // From the stern to the bow along either side.
      for (const side of [-1, 1]) {
        let p = keepOnDeck(deck!, { x: side * 0.9, z: -3 });
        for (let i = 0; i < 120; i++) p = walkDeck(deck!, p, { x: p.x + side * 0.02, z: p.z + 0.06 });
        expect(p.z).toBeGreaterThan(2.4);
      }
    }
  });
  it('lets nobody over the side or through the cabin', () => {
    for (const { deck } of [launch, cog])
      for (let i = 0; i < 400; i++) {
        const p = keepOnDeck(deck!, { x: Math.sin(i * 12.9) * 6, z: Math.sin(i * 7.3) * 9 });
        expect(Math.abs(p.x)).toBeLessThanOrEqual(halfAt(deck!, p.z) - 0.25);
        for (const f of deck!.fixtures.filter((q) => q.solid))
          expect(Math.abs(p.x - f.x) < f.w / 2 + 0.2 && Math.abs(p.z - f.z) < f.d / 2 + 0.2, JSON.stringify([p, f.x, f.z])).toBe(false);
      }
  });
  it('turns places on it into places in the world and back', () => {
    const ride = { x: 40, z: -12, yawRad: 0.8 };
    const back = worldToDeck(ride, onDeckToWorld(ride, { x: 1.1, z: -2 }));
    expect(back.x).toBeCloseTo(1.1);
    expect(back.z).toBeCloseTo(-2);
  });
});

describe('aboard', () => {
  it('is stepped onto from the jetty, and stood on', () => {
    const { ctrl, game } = goAboard();
    const me = ctrl.getPlayer();
    expect(ctrl.getDeck()).not.toBeNull();
    expect(ctrl.getHelm()).toBeNull();
    expect(me.y).toBeCloseTo(RIDES.launch!.deck!.y, 1);
    expect(boatOf(game, game.player.id)).not.toBeNull();
    // Nothing they do on foot moves the boat.
    const { x, z } = ctrl.getRide()!.state;
    run(ctrl, 2, { moveX: 0, moveZ: 1 });
    expect(ctrl.getRide()!.state).toMatchObject({ x, z });
    expect(ctrl.getPlayer().posture).toBe('stand');
  });

  /** Out to sea with the wheel in hand, and then let go of. */
  function underWay() {
    const at = goAboard();
    at.ctrl.takeHelm();
    run(at.ctrl, 12, { throttle: 1, steer: 0 });
    expect(at.ctrl.getRide()!.state.speed).toBeGreaterThan(2);
    at.ctrl.leaveHelm();
    return at;
  }

  it('carries whoever walks about on it while it sails on', () => {
    const { ctrl } = underWay();
    expect(ctrl.cruising).toBe(true);
    const start = { ...ctrl.getDeck()!.aboard };
    const sea = { ...ctrl.getRide()!.state };
    run(ctrl, 1);
    const after = ctrl.getRide()!.state;
    expect(Math.hypot(after.x - sea.x, after.z - sea.z)).toBeGreaterThan(2);
    // Standing still, they are where they were on the deck, and don't move their feet.
    expect(ctrl.getDeck()!.aboard.x).toBeCloseTo(start.x);
    expect(ctrl.getPlayer().locomotion).toBe('idle');
    const { yawRad } = after;
    run(ctrl, 1.5, { moveX: -Math.sin(yawRad), moveZ: -Math.cos(yawRad) });
    expect(ctrl.getDeck()!.aboard.z).toBeLessThan(start.z - 1);
    const at = onDeckToWorld(ctrl.getRide()!.state, ctrl.getDeck()!.aboard);
    expect(ctrl.getPlayer().x).toBeCloseTo(at.x);
    expect(ctrl.getPlayer().z).toBeCloseTo(at.z);
    expect(ctrl.getPlayer().speedMps).toBeLessThan(2);
  });

  it('will not be got off while under way, and stops when told', () => {
    const { ctrl, game } = underWay();
    expect(ctrl.dismount()).toBe(false);
    expect(ctrl.takeNotice()).toMatch(/under way/);
    ctrl.setCruise(false);
    run(ctrl, 6);
    expect(ctrl.getRide()!.state.speed).toBe(0);
    expect(interactablesNear(game, ctrl).map((i) => i.id)).not.toContain('deck:ashore');
    expect(ctrl.dismount()).toBe(true);
    expect(ctrl.getRide()).toBeNull();
    expect(ctrl.swimming).toBe(true);
  });

  it('stops by itself before it runs aground', () => {
    const { ctrl, pier } = goAboard();
    ctrl.takeHelm();
    run(ctrl, 14, { throttle: 1, steer: 0 });
    // Round, and back toward the shore.
    const home = Math.atan2(pier.x + 25 - ctrl.getPlayer().x, pier.z - 40 - ctrl.getPlayer().z);
    run(
      ctrl,
      30,
      { moveX: Math.sin(home), moveZ: Math.cos(home) },
      () => Math.abs(Math.sin(ctrl.getRide()!.state.yawRad - home)) < 0.03 && Math.cos(ctrl.getRide()!.state.yawRad - home) > 0,
    );
    ctrl.leaveHelm();
    run(ctrl, 90, {}, () => !ctrl.cruising);
    expect(ctrl.cruising).toBe(false);
    run(ctrl, 6);
    const { state, spec } = ctrl.getRide()!;
    expect(state.speed).toBe(0);
    expect(ctrl.getOpenWorld().blocked(state.x, state.z, spec.radius, undefined, 'boat')).toBe(false);
  });

  it('is saved with them on it, and they carry on from the same boards', () => {
    const { ctrl, game } = underWay();
    ctrl.setCruise(false);
    run(ctrl, 6);
    run(ctrl, 1, { moveX: 1, moveZ: 0 });
    recordWorldPosition(game);
    expect(worldPositionOf(game.world)?.aboard).toBeDefined();
    const loaded = Game.load(town, game.save()).game;
    const back = new WorldController(loaded);
    back.step(DT, {});
    expect(back.getDeck()).not.toBeNull();
    const [a, b] = [ctrl.getPlayer(), back.getPlayer()];
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.15);
    expect(b.y).toBeCloseTo(a.y);
    expect(Game.replay(town, game.log).unknown).toEqual([]);
  });

  it('offers the wheel, the bench and the way off, each where it is', () => {
    const { ctrl, game } = goAboard();
    const { deck, aboard: me } = ctrl.getDeck()!;
    const ids = () => interactablesNear(game, ctrl).map((i) => i.id);
    expect(ids()).toContain('deck:ashore');
    Object.assign(me, deck.helm);
    ctrl.step(DT, {});
    expect(ids()).toContain('deck:helm');
    Object.assign(me, keepOnDeck(deck, deck.seats[0]!));
    ctrl.step(DT, {});
    expect(ids()).toContain('deck:seat');
    ctrl.sitAt(0, 0);
    expect(ctrl.getPlayer().posture).toBe('sit');
    run(ctrl, 0.5, { moveX: 0, moveZ: 1 });
    expect(ctrl.getPlayer().posture).toBe('stand');
  });
});
