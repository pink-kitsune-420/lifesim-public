import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { boatOf, boatsAway, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, swimOf, takeBoat } from '@lifesim/bundled';
import { AFLOAT, WADE } from '../src/lib/world/in-water';
import { interactablesNear } from '../src/lib/world/interactables';
import { PUBLIC_BOAT } from '../src/lib/world/street-things';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS, DEFAULT_MODS)).content;
const medieval = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const worlds = [
  { content: city, make: () => Game.create(city, 'city.new-in-town', { seed: 3, player }) },
  { content: town, make: () => Game.create(town, 'town.cottage', { seed: 3, player }) },
  { content: medieval, make: () => Game.create(medieval, 'aldermere.cottage', { seed: 3, player }) },
];
const DT = 1 / 30;

/** Outside, by the nearest jetty of the town. */
function byWater(game: Game) {
  const ctrl = new WorldController(game);
  expect(ctrl.stepOutside()).toBe(true);
  const open = ctrl.getOpenWorld();
  const { x, z } = ctrl.getPlayer();
  const [near] = open
    .near(x, z, 500)
    .flatMap((c) => c.moorings)
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  expect(near, 'a mooring somewhere near town').toBeDefined();
  const pier = open.chunkAt(near!.x, near!.z).piers.find((p) => Math.hypot(p.x - near!.x, p.z - near!.z) < 9)!;
  expect(pier, 'a jetty beside it').toBeDefined();
  return { ctrl, open, boat: near!, pier };
}
const run = (c: WorldController, seconds: number, input: Parameters<WorldController['step']>[1], until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) c.step(DT, input);
};
/** Off the open end of the jetty, into deep water. */
function swimOut(ctrl: WorldController, pier: { x: number; z: number; d: number }) {
  const { open } = { open: ctrl.getOpenWorld() };
  const out = open.depthAt(pier.x, pier.z + pier.d / 2 + 0.4) > open.depthAt(pier.x, pier.z - pier.d / 2 - 0.4) ? 1 : -1;
  ctrl.goTo(pier.x, pier.z);
  run(ctrl, 14, { moveX: 0, moveZ: out }, () => ctrl.swimming);
  return out;
}

describe('water', () => {
  it('has jetties with a boat that floats free beside them, wherever there is water', () => {
    for (const { make } of worlds) {
      const { ctrl, open, boat, pier } = byWater(make());
      open.afloat = [];
      expect(open.blocked(boat.x, boat.z, 0.8, undefined, 'boat')).toBe(false);
      expect(open.blocked(pier.x, pier.z, 0.34)).toBe(false);
      expect(open.depthAt(pier.x, pier.z)).toBe(0);
      expect(ctrl.getLooseThings).toBeTypeOf('function');
    }
  });

  it('gets deeper away from the shore, without a step', () => {
    const { open, pier } = byWater(worlds[2]!.make());
    let last = 0;
    for (let x = pier.x + 9; x > pier.x + 1.2; x -= 0.1) {
      const now = open.depthAt(x, pier.z);
      expect(Math.abs(now - last)).toBeLessThan(0.12);
      last = now;
    }
  });

  it('can be swum in and climbed out of, and the game hears about it', () => {
    for (const { content, make } of worlds) {
      const game = make();
      const { ctrl, pier } = byWater(game);
      const out = swimOut(ctrl, pier);
      expect(ctrl.swimming).toBe(true);
      const me = ctrl.getPlayer();
      expect(me.water! - me.y).toBeCloseTo(AFLOAT, 1);
      run(ctrl, 0.3, { moveX: 0, moveZ: out });
      expect(['swimming', 'treading']).toContain(ctrl.getPlayer().motion);
      // Saved out in the water, and still there afterwards.
      recordWorldPosition(game);
      const back = new WorldController(Game.load(content, game.save()).game);
      expect(back.swimming).toBe(true);
      expect(Math.hypot(back.getPlayer().x - ctrl.getPlayer().x, back.getPlayer().z - ctrl.getPlayer().z)).toBeLessThan(0.1);
      const skill = game.stat(game.player.id, 'skill.swimming');
      run(ctrl, 20, { moveX: 0, moveZ: -out }, () => ctrl.getPlayer().water === undefined);
      expect(ctrl.getPlayer().y).toBeCloseTo(ctrl.groundAt(ctrl.getPlayer().x, ctrl.getPlayer().z), 1);
      expect(ctrl.getPlayer().motion).toBeUndefined();
      recordWorldPosition(game);
      expect(game.stat(game.player.id, 'skill.swimming')).toBeGreaterThan(skill);
      expect(game.hasCondition(game.player.id, 'soaked')).toBe(true);
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });

  it('is only waded into by those who cannot swim, and says why', () => {
    const game = worlds[2]!.make();
    game.addStats(game.player.id, { 'need.energy': 3 - game.stat(game.player.id, 'need.energy') });
    expect(swimOf(game, game.player.id).reason).toBe('Too tired to swim.');
    const { ctrl, open, pier } = byWater(game);
    ctrl.takeNotice();
    ctrl.goTo(pier.x - 5, pier.z + 6);
    let deepest = 0;
    let said: string | null = null;
    for (let i = 0; i < 30 * 12; i++) {
      ctrl.step(DT, { moveX: 0, moveZ: -1 });
      const me = ctrl.getPlayer();
      deepest = Math.max(deepest, open.depthAt(me.x, me.z));
      said ??= ctrl.takeNotice();
    }
    expect(deepest).toBeGreaterThan(WADE * 0.6);
    expect(deepest).toBeLessThanOrEqual(WADE + 0.01);
    expect(said).toBe('Too tired to swim.');
  });

  it('washes you ashore when your strength gives out', () => {
    const game = worlds[2]!.make();
    game.addStats(game.player.id, { 'need.energy': 12 - game.stat(game.player.id, 'need.energy') });
    const { ctrl, open, pier } = byWater(game);
    ctrl.setClock(4, true);
    swimOut(ctrl, pier);
    run(ctrl, 60, {}, () => ctrl.washedUp);
    expect(ctrl.washedUp).toBe(true);
    const me = ctrl.getPlayer();
    expect(open.depthAt(me.x, me.z)).toBe(0);
    recordWorldPosition(game);
    expect(game.perform('core-life.washed-ashore||').ok).toBe(true);
    expect(game.hasCondition(game.player.id, 'half-drowned')).toBe(true);
  });

  it('keeps people who live there on dry land', () => {
    const { open, boat } = byWater(worlds[2]!.make());
    expect(open.blocked(boat.x, boat.z, 0.3)).toBe(true);
    const at = open.nearestFree(boat.x, boat.z, 0.3);
    expect(open.depthAt(at.x, at.z)).toBe(0);
  });
});

describe('boats', () => {
  it('can be taken out, stay on the water, and lie where they are left', () => {
    for (const { content, make } of worlds) {
      const game = make();
      const { ctrl, open, boat, pier } = byWater(game);
      ctrl.goTo(pier.x + 0.6, boat.z);
      const found = interactablesNear(game, ctrl).find((i) => i.kind === 'vehicle')!;
      expect(found?.target).toBe(`${PUBLIC_BOAT}${boat.id}`);
      expect(found.verb).toBe('Get in');
      expect(
        ctrl.mount(
          found.spec!,
          ctrl.getLooseThings().find((t) => t.id === found.target)!,
        ),
      ).toBe(true);
      expect(takeBoat(game, game.player.id, boat.id)).toBeNull();
      recordWorldPosition(game);
      expect(ctrl.getLooseThings().some((t) => t.id === found.target)).toBe(false);
      const from = ctrl.getPlayer();
      for (const [moveX, moveZ] of [
        [1, 0],
        [0, -1],
        [-1, 0],
        [0, 1],
      ] as const)
        for (let i = 0; i < 30 * 6; i++) {
          ctrl.step(DT, { moveX, moveZ });
          const me = ctrl.getPlayer();
          expect(open.depthAt(me.x, me.z)).toBeGreaterThan(0.25);
        }
      expect(Math.hypot(ctrl.getPlayer().x - from.x, ctrl.getPlayer().z - from.z)).toBeGreaterThan(0.5);

      // Saved while out in it.
      recordWorldPosition(game);
      const again = Game.load(content, game.save()).game;
      expect(new WorldController(again).getRide()?.spec.by).toBe('boat');
      expect(boatOf(again, again.player.id)).toBe(boat.id);

      const { x, z } = ctrl.getRide()!.state;
      expect(ctrl.dismount()).toBe(true);
      recordWorldPosition(game);
      expect(boatOf(game, game.player.id)).toBeNull();
      expect(Math.hypot(boatsAway(game.world)[boat.id]!.x - x, boatsAway(game.world)[boat.id]!.z - z)).toBeLessThan(0.02);
      const lies = ctrl.getLooseThings().find((t) => t.id === found.target)!;
      expect(Math.hypot(lies.x - x, lies.z - z)).toBeLessThan(0.02);
      expect(Game.replay(content, game.log).world).toEqual(game.world);
    }
  });

  it('is offered as a choice in the views without walking, and only by water', () => {
    const game = worlds[1]!.make();
    const ids = () => game.options(game.player.id).map((o) => o.key.split('|')[0]);
    expect(ids()).not.toContain('core-life.swim');
    game.emit('move', { who: game.player.id, to: 'harbour.quay' });
    expect(ids()).toEqual(expect.arrayContaining(['core-life.swim', 'core-life.boat-trip', 'transport.buy']));
    expect(game.perform('core-life.swim||').ok).toBe(true);
    expect(game.hasCondition(game.player.id, 'soaked')).toBe(true);
  });
});
