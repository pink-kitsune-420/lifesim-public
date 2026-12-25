import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { chargeLeft, DRONE_KINDS, droneOf, dronesWith, keepDrone, sendDrone, stowDrone, takePhoto } from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
function start(...items: string[]) {
  const game = Game.create(content, 'city.new-in-town', { seed: 5, player });
  for (const i of items) game.give(game.player.id, i, 1);
  return { game, me: game.player.id };
}
const AT = { x: 0, z: 0, yaw: 0 };

describe('drones', () => {
  it('are sold where gear is, and not known in a world without engines', () => {
    const { game } = start();
    expect(Object.values(game.world.places).some((p) => p.tags.includes('shop:gear'))).toBe(true);
    for (const k of DRONE_KINDS) expect(content.items.get(k.id)?.tags).toContain('sold:gear');
    const old = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
    expect(old.items.get('rover')).toBeUndefined();
  });

  it('go out one at a time, and only if you have one', () => {
    const { game, me } = start('camera-drone', 'rover');
    expect(sendDrone(game, me, 'carrying-drone', AT)).toMatch(/don’t have/);
    expect(sendDrone(game, me, 'rover', AT)).toBeNull();
    expect(sendDrone(game, me, 'camera-drone', AT)).toMatch(/One at a time/);
    stowDrone(game, me);
    expect(sendDrone(game, me, 'camera-drone', AT)).toBeNull();
  });

  it('charge while they are put away, and say how long that takes', () => {
    const { game, me } = start('camera-drone');
    sendDrone(game, me, 'camera-drone', AT);
    keepDrone(game, me, { ...droneOf(game.world, me)!, charge: 0.05 });
    stowDrone(game, me);
    expect(dronesWith(game, me)[0]!.reason).toMatch(/Charging. Give it \d+ more minutes/);
    game.advance(30);
    expect(chargeLeft(game, me, 'camera-drone')).toBeGreaterThan(0.4);
    expect(dronesWith(game, me)[0]!.reason).toBeNull();
    game.advance(60);
    expect(chargeLeft(game, me, 'camera-drone')).toBe(1);
  });

  it('come along when their owner goes elsewhere', () => {
    const { game, me } = start('camera-drone');
    sendDrone(game, me, 'camera-drone', AT);
    game.emit('move', { who: me, to: Object.keys(game.world.places).find((p) => p !== game.player.location)! });
    expect(droneOf(game.world, me)).toBeNull();
    expect(game.has(me, 'camera-drone')).toBeTruthy();
  });

  it('a photo is worth most the first time, and nothing twice in a day', () => {
    const { game, me } = start('camera-drone');
    game.setStats(me, { 'need.fun': 40 });
    expect(takePhoto(game, me, 'the park')).toContain('the park');
    const once = game.stat(me, 'need.fun');
    expect(once).toBeGreaterThan(44);
    expect(takePhoto(game, me, 'the park')).toMatch(/Another one/);
    expect(game.stat(me, 'need.fun')).toBe(once);
  });

  it('can go out from the text view too', () => {
    const { game, me } = start('camera-drone');
    const open = Object.values(game.world.places).find((p) => !p.rooms?.length)!;
    game.emit('move', { who: me, to: open.id });
    const offer = game.options(me, { action: 'drones.outing' });
    expect(offer).toHaveLength(1);
    expect(offer[0]!.enabled).toBe(true);
    game.perform(offer[0]!.key);
    expect(droneOf(game.world, me)).toBeNull();
    expect(chargeLeft(game, me, 'camera-drone')).toBeLessThan(0.6);
  });
});
