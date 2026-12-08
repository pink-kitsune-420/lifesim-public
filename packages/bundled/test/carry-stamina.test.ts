import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BULKY_DELIVERY_FEE,
  BUNDLED_MODS,
  DEFAULT_MODS,
  carrySummary,
  containerItemCount,
  homeContainerId,
  homeStorageSummary,
  setEquippedBag,
  transferStorageItem,
  vehicleCargoSummary,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 42, sandbox = false) =>
  Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Avery', pronouns: 'they', age: 25, ...(sandbox ? { sandbox: true } : {}) },
  });

describe('Realistic Pockets, Home Storage, Vehicle Cargo & Travel Stamina', () => {
  it('computes garment pockets, bag carry expansion, and encumbered state cleanly', () => {
    const g = start(11);
    const base = carrySummary(g, 'player');
    expect(base.pocketCapacity).toBe(4);
    expect(base.pocketMaxSize).toBe('small');

    // Equip Waterproof Parka (3 medium) + Cargo Utility Pants (4 small) -> 7 pocket capacity up to medium!
    g.give('player', 'waterproof-parka', 1);
    g.give('player', 'cargo-pants', 1);
    g.emit('style.equip', { who: 'player', slot: 'outerwear', garment: 'waterproof-parka' });
    g.emit('style.equip', { who: 'player', slot: 'bottom', garment: 'cargo-pants' });
    const withPockets = carrySummary(g, 'player');
    expect(withPockets.pocketCapacity).toBe(7);
    expect(withPockets.pocketMaxSize).toBe('medium');

    // Carrying heavy overflow triggers 'encumbered' until relieved by a bag or home storage
    g.give('player', 'laptop', 1);
    g.give('player', 'espresso-maker', 1);
    g.give('player', 'acoustic-guitar', 1);
    g.give('player', 'gym-gear', 1);
    g.give('player', 'groceries', 4);
    expect(carrySummary(g, 'player').loadLevel).toBe('overloaded');
    expect(g.hasCondition('player', 'encumbered')).toBe(true);

    // Equip a Weekender Duffel (10 large) -> expands bag capacity dramatically
    g.give('player', 'weekender-duffel', 1);
    setEquippedBag(g, 'player', 'weekender-duffel');
    expect(carrySummary(g, 'player').activeBag?.id).toBe('weekender-duffel');
    expect(carrySummary(g, 'player').activeBag?.capacity).toBe(10);

    // Move home and stash items in Home Pantry & Home Stash -> clears encumbered state
    g.emit('move', { who: 'player', to: g.player.homeId! });
    const pantry = homeContainerId(g.player.homeId!, 'pantry');
    const stash = homeContainerId(g.player.homeId!, 'general');
    expect(transferStorageItem(g, 'player', 'person', pantry, 'groceries', 4).ok).toBe(true);
    expect(transferStorageItem(g, 'player', 'person', stash, 'espresso-maker', 1).ok).toBe(true);
    expect(transferStorageItem(g, 'player', 'person', stash, 'acoustic-guitar', 1).ok).toBe(true);
    expect(carrySummary(g, 'player').loadLevel).not.toBe('overloaded');
    expect(g.hasCondition('player', 'encumbered')).toBe(false);

    // Cooking at home automatically draws groceries from Home Pantry even if person has 0
    g.give('player', 'groceries', -g.has('player', 'groceries'));
    expect(g.has('player', 'groceries')).toBe(0);
    const cookOpt = g.options().find((o) => o.actionId === 'core-life.cook');
    expect(cookOpt?.enabled).toBe(true);
    const beforePantry = containerItemCount(g, pantry, 'groceries');
    expect(g.perform(cookOpt!.key).ok).toBe(true);
    expect(containerItemCount(g, pantry, 'groceries')).toBe(beforePantry - 1);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('expands Home Closet/Pantry/Stash with storage furniture and handles bulky delivery vs car trunk', () => {
    const g = start(22);
    const homeId = g.player.homeId!;
    const beforeCloset = homeStorageSummary(g, 'player').find((h) => h.kind === 'closet')!.capacity;

    // Move to furniture shop during open hours & buy bulky Oak Wardrobe (no car -> home delivery +€8)
    g.emit('time.advance', { to: 11 * 60 });
    const furnShop = Object.values(g.world.places).find((p) => p.tags.includes('shop:furniture'))!;
    g.emit('move', { who: 'player', to: furnShop.id });
    g.setStats('player', { money: 600 });
    const buyWardrobe = g.options().find((o) => o.actionId === 'core-life.buy' && o.variant === 'oak-wardrobe');
    expect(buyWardrobe?.enabled).toBe(true);
    expect(buyWardrobe?.description).toContain('Home delivery');
    expect(g.perform(buyWardrobe!.key).ok).toBe(true);
    expect(g.stat('player', 'money')).toBe(600 - 260 - BULKY_DELIVERY_FEE);
    // Delivered straight into Home Stash (not jammed into player pockets!)
    expect(g.has('player', 'oak-wardrobe')).toBe(0);
    expect(containerItemCount(g, homeContainerId(homeId, 'general'), 'oak-wardrobe')).toBe(1);

    // Go home and set up the delivered Oak Wardrobe -> Closet expands by +18!
    g.emit('move', { who: 'player', to: homeId });
    const setupOpt = g.options().find((o) => o.actionId === 'home.set-up' && o.variant === 'oak-wardrobe');
    expect(setupOpt?.enabled).toBe(true);
    expect(g.perform(setupOpt!.key).ok).toBe(true);
    const afterCloset = homeStorageSummary(g, 'player').find((h) => h.kind === 'closet')!.capacity;
    expect(afterCloset).toBe(beforeCloset + 18);

    // Now test parked Car trunk: loads bulky sofa straight into trunk with €0 delivery fee!
    g.setFlag('player', 'vehicles', [{ uid: 'v-car-1', kind: 'car', at: furnShop.id }]);
    g.emit('move', { who: 'player', to: furnShop.id });
    g.setStats('player', { money: 500 });
    const buySofa = g.options().find((o) => o.actionId === 'core-life.buy' && o.variant === 'sofa');
    expect(buySofa?.description).toContain('Car trunk');
    expect(g.perform(buySofa!.key).ok).toBe(true);
    expect(g.stat('player', 'money')).toBe(500 - 150);
    const carCargo = vehicleCargoSummary(g, 'player').find((v) => v.uid === 'v-car-1')!;
    expect(carCargo.items.some((it) => it.id === 'sofa')).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('drains realistic energy for walking, manual biking vs e-biking, and blocks exhausted biking', () => {
    const g = start(33);
    const startPlace = g.player.location;
    const farPlace = Object.values(g.world.places).find((p) => p.public && p.id !== startPlace && p.district !== g.place(startPlace).district)!;

    // 1. Walking drains noticeable energy and shows estimated energy cost in description
    g.setStats('player', { 'need.energy': 90 });
    const walkOpt = g.options().find((o) => o.actionId === 'core-life.travel' && o.variant === `walk:${farPlace.id}`);
    expect(walkOpt?.enabled).toBe(true);
    expect(walkOpt?.description).toMatch(/−\d+ energy/);
    expect(g.perform(walkOpt!.key).ok).toBe(true);
    const energyAfterWalk = g.stat('player', 'need.energy');
    expect(energyAfterWalk).toBeLessThan(88);

    // 2. Manual Bike drains more energy than City E-Bike over the same trip
    const runRide = (kind: 'bike' | 'ebike', mode: 'bike' | 'ebike') => {
      const r = start(34);
      r.setFlag('player', 'vehicles', [{ uid: `v-${kind}`, kind, at: r.player.location }]);
      r.setStats('player', { 'need.energy': 90 });
      const opt = r.options().find((o) => o.actionId === 'core-life.travel' && o.variant === `${mode}:${farPlace.id}`);
      expect(opt?.enabled).toBe(true);
      r.perform(opt!.key);
      return 90 - r.stat('player', 'need.energy');
    };
    const manualDrain = runRide('bike', 'bike');
    const ebikeDrain = runRide('ebike', 'ebike');
    expect(manualDrain).toBeGreaterThan(ebikeDrain);

    // 3. Exhausted character (<15 energy) cannot pedal manual bike, while walking remains allowed
    const tired = start(35);
    tired.setFlag('player', 'vehicles', [{ uid: 'v-b', kind: 'bike', at: tired.player.location }]);
    tired.setStats('player', { 'need.energy': 10 });
    const tiredBike = tired.options().find((o) => o.actionId === 'core-life.travel' && o.variant === `bike:${farPlace.id}`);
    expect(tiredBike?.enabled).toBe(false);
    expect(tiredBike?.reason).toContain('exhausted');
    const tiredWalk = tired.options().find((o) => o.actionId === 'core-life.travel' && o.variant === `walk:${farPlace.id}`);
    expect(tiredWalk?.enabled).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
