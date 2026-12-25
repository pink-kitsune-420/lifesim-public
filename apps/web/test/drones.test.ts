import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, droneOf, groundPiles, groundsOf, letGo, modsForSetting, sendDrone, stowDrone, takeHold } from '@lifesim/bundled';
import { droneParts } from '../src/lib/world/drones';
import { interactablesNear } from '../src/lib/world/interactables';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const DT = 1 / 30;
type Input = Parameters<WorldController['step']>[1];
const run = (c: WorldController, seconds: number, input: Input = {}, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) c.step(DT, input);
};
const cityContent = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

/** Out on the street with one of each, and `kind` already sent out. */
function out(kind: string) {
  const game = Game.create(cityContent, 'city.new-in-town', { seed: 11, player });
  const me = game.player.id;
  for (const id of ['camera-drone', 'carrying-drone', 'rover']) game.give(me, id, 1);
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const { x, z } = ctrl.getPlayer();
  const at = ctrl.getOpenWorld().nearestFree(x, z + 1.2, 0.35);
  expect(sendDrone(game, me, kind, { ...at, yaw: 0 })).toBeNull();
  return { game, me, ctrl, open: ctrl.getOpenWorld(), drone: ctrl.getDrone()! };
}

describe('something sent out instead of going yourself', () => {
  it('goes where it is steered while they stand still with the controller', () => {
    const { ctrl, open, drone } = out('camera-drone');
    const was = { ...ctrl.getPlayer() };
    run(ctrl, 5, { rise: 1 });
    expect(drone.y - open.groundAt(drone.x, drone.z)).toBeGreaterThan(12);
    run(ctrl, 3, { moveX: 1 });
    expect(drone.far(was)).toBeGreaterThan(8);
    expect(Math.hypot(ctrl.getPlayer().x - was.x, ctrl.getPlayer().z - was.z)).toBeLessThan(0.05);
    expect(ctrl.getPlayer().motion).toBe('steering');
    expect(ctrl.getFocus()).toMatchObject({ x: drone.x, z: drone.z });
    expect(ctrl.getStreetMovers().some((m) => m.id === 'drone:mine')).toBe(true);
  });

  it('never goes past what the signal reaches, and never through anything', () => {
    const { ctrl, open, drone } = out('camera-drone');
    let deepest = Infinity;
    for (const [moveX, moveZ] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [-1, -1],
    ] as const)
      // prettier-ignore
      run(ctrl, 25, { moveX, moveZ, sprint: true }, () => {
        expect(drone.far(ctrl.getPlayer())).toBeLessThan(drone.kind.range + 0.5);
        deepest = Math.min(deepest, drone.y - open.topOver(drone.x, drone.z, 0.2));
        return false;
      });
    expect(deepest).toBeGreaterThan(-0.05);
    expect(ctrl.takeNotice()).toMatch(/signal/);
  });

  for (const kind of ['camera-drone', 'rover'])
    it(`comes home by itself before the battery is gone: ${kind}`, () => {
      const { ctrl, drone } = out(kind);
      run(ctrl, 14, { moveX: 1, moveZ: 0.4 });
      expect(drone.far(ctrl.getPlayer())).toBeGreaterThan(5);
      drone.charge = 0.121;
      // Even while they go on pushing it away.
      run(ctrl, 60, { moveX: 1 }, () => drone.home);
      expect(drone.home).toBe(true);
      expect(drone.charge).toBeGreaterThan(0);
    });

  it('a rover keeps out of walls and off the water', () => {
    const { ctrl, open, drone } = out('rover');
    for (const [moveX, moveZ] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const)
      // prettier-ignore
      run(ctrl, 12, { moveX, moveZ, sprint: true }, () => {
        expect(open.blocked(drone.x, drone.z, 0.25)).toBe(false);
        expect(open.overWater(drone.x, drone.z)).toBe(false);
        return false;
      });
  });

  it('is still up there after saving and loading, with what is left in it', () => {
    const { game, ctrl, drone, open } = out('camera-drone');
    run(ctrl, 4, { rise: 1, moveX: 1 });
    recordWorldPosition(game);
    const again = Game.load(cityContent, structuredClone(game.save())).game;
    const back = new WorldController(again).getDrone()!;
    expect(back.kind.id).toBe('camera-drone');
    expect(back.x).toBeCloseTo(drone.x, 1);
    expect(back.y - open.groundAt(back.x, back.z)).toBeCloseTo(drone.y - open.groundAt(drone.x, drone.z), 1);
    expect(back.charge).toBeCloseTo(drone.charge, 1);
    expect(Game.replay(cityContent, game.log).world.characters[game.player.id]!.flags).toEqual(game.world.characters[game.player.id]!.flags);
  });

  it('fetches what is lying about, and can set it down somewhere else', () => {
    const { game, me, ctrl, drone } = out('carrying-drone');
    game.emit('world.ground.add', { id: 'pile-test', place: game.player.location, room: null, x: drone.x, z: drone.z });
    game.give(me, 'toolbox', 1);
    game.emit('storage.transfer', { who: me, from: 'person', to: 'ground:pile-test', item: 'toolbox', qty: 1 });
    recordWorldPosition(game);
    expect(interactablesNear(game, ctrl).map((i) => i.verb)).toContain('Take hold of it');
    expect(takeHold(game, me)).toBe(true);
    expect(game.has(me, 'toolbox')).toBeFalsy();
    expect(groundPiles(game).some((p) => p.items.some((i) => i.id === 'toolbox'))).toBe(false);
    expect(droneOf(game.world)?.load).toEqual({ item: 'toolbox' });
    expect(letGo(game, me)).toBe(true);
    expect(game.has(me, 'toolbox')).toBeFalsy();
    expect(groundPiles(game).some((p) => p.items.some((i) => i.id === 'toolbox'))).toBe(true);
    expect(takeHold(game, me)).toBe(true);
    stowDrone(game, me);
    expect(game.has(me, 'toolbox')).toBeTruthy();
    expect(droneOf(game.world)).toBeNull();
  });

  it('only a rover goes where there is no air', () => {
    const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
    const game = Game.create(content, 'farlight.marigold', { seed: 11, player });
    const me = game.player.id;
    const grounds = groundsOf(game.world);
    game.setFlag(undefined, 'grounds', { ...grounds, nacre: { ...grounds.nacre, air: 'none' } } as never);
    for (const id of ['camera-drone', 'rover']) game.give(me, id, 1);
    game.emit('move', { who: me, to: 'shelf.breath' });
    expect(sendDrone(game, me, 'camera-drone', { x: 0, z: 0, yaw: 0 })).toMatch(/no air/);
    expect(sendDrone(game, me, 'rover', { x: 0, z: 0, yaw: 0 })).toBeNull();
  });

  it('is built of parts every view can draw', () => {
    for (const look of ['camera', 'carrier', 'rover']) {
      const [bare, full] = [droneParts(look), droneParts(look, true)];
      expect(bare.length).toBeGreaterThan(5);
      expect(full.length).toBe(bare.length + 1);
    }
  });
});
