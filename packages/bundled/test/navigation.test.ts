import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  actionCategoriesOf,
  isUtilityCategory,
  registerActionCategory,
  registerActionLauncher,
  resolveActionCategoryOrder,
  resolveActionLaunchers,
  roomsOfPlace,
  setCycleMode,
  spotsOfRoom,
} from '../src';

function createCityGame(extraMods: ModDefinition[] = []) {
  const mods = [...BUNDLED_MODS, ...extraMods];
  const enabled = [...DEFAULT_MODS, ...extraMods.map((m) => m.id)];
  const content = loadMods(mods, enabled).content;
  return Game.create(content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
}

describe('modular navigation taxonomy & launcher registry', () => {
  it('registers all canonical categories cleanly with utility categories strictly last and zero Room leftovers', () => {
    const g = createCityGame();
    const order = resolveActionCategoryOrder(g);
    const known = new Set(order);

    // Every utility category appears strictly after every non-utility category
    const nonUtilityIdx = order.map((id, i) => (isUtilityCategory(g, id) ? -1 : i));
    const utilityIdx = order.map((id, i) => (isUtilityCategory(g, id) ? i : Infinity));
    expect(Math.max(...nonUtilityIdx)).toBeLessThan(Math.min(...utilityIdx));

    // Verify all bundled non-dialogue/non-travel action categories are canonical and none use "Room"
    const excluded = new Set(['Social', 'Romance', 'Talk', 'Story', 'Travel']);
    const unranked: string[] = [];
    for (const def of g.content.actions.all()) {
      expect(def.category, `${def.id} should not use legacy Room category`).not.toBe('Room');
      if (!excluded.has(def.category) && !known.has(def.category)) {
        unranked.push(`${def.id}:${def.category}`);
      }
    }
    expect(unranked).toEqual([]);
  });

  it('places re-categorized actions in their intuitive canonical categories', () => {
    const g = createCityGame();
    const catOf = (id: string) => g.content.actions.get(id)?.category;

    expect(catOf('core-life.drink-water')).toBe('Needs');
    expect(catOf('core-life.unwind')).toBe('Leisure');
    expect(catOf('core-life.people-watch')).toBe('Leisure');
    expect(catOf('core-life.trait-sketch')).toBe('Leisure');
    expect(catOf('core-life.photograph')).toBe('Leisure');
    expect(catOf('core-life.busk')).toBe('Leisure');
    expect(catOf('core-life.trait-deep-study')).toBe('Skills');
    expect(catOf('core-life.self-train')).toBe('Fitness');
    expect(catOf('core-life.workout')).toBe('Fitness');
    expect(catOf('core-life.trait-jog')).toBe('Fitness');
    expect(catOf('core-life.run-today-routine')).toBe('Fitness');
    expect(catOf('core-life.join-live-class')).toBe('Fitness');
    expect(catOf('health.take')).toBe('Health');
  });

  it('resolves contextual launchers per place, room, spot, and health state without colliding with category names', () => {
    const g = createCityGame();
    const categoryNames = actionCategoriesOf(g).map((c) => c.id);

    // 1. At home: kitchen, training, context-aware storage, furnish, room-art
    const home = g.place(g.player.homeId!);
    g.emit('move', { who: g.player.id, to: home.id });
    const homeRooms = roomsOfPlace(home);
    const kitchenRoom = homeRooms.find((r) => r.id === 'kitchen') ?? null;
    const bedroomRoom = homeRooms.find((r) => r.id === 'bedroom') ?? null;

    const homeKitchenLaunchers = resolveActionLaunchers({
      game: g,
      place: home,
      room: kitchenRoom,
      spot: null,
      surface: 'act',
      hasShop: false,
      shopCount: 0,
      hasGames: false,
      gameCount: 0,
    });
    expect(homeKitchenLaunchers.map((l) => l.id)).toContain('core.kitchen');
    expect(homeKitchenLaunchers.map((l) => l.id)).toContain('core.train');
    expect(homeKitchenLaunchers.find((l) => l.id === 'core.storage')?.target.id).toBe('fridge');
    expect(homeKitchenLaunchers.map((l) => l.id)).toContain('core.furnish');

    const homeBedroomLaunchers = resolveActionLaunchers({
      game: g,
      place: home,
      room: bedroomRoom,
      spot: null,
      surface: 'rail',
      hasShop: false,
      shopCount: 0,
      hasGames: false,
      gameCount: 0,
    });
    expect(homeBedroomLaunchers.find((l) => l.id === 'core.storage')?.target.id).toBe('closet');

    // 2. Contextual health launcher activates when HRT dose is due or at a clinic
    setCycleMode(g, g.player.id, 'estrogen-hrt', { route: 'pills' });
    const withDueDose = resolveActionLaunchers({
      game: g,
      place: home,
      room: bedroomRoom,
      spot: null,
      surface: 'act',
      hasShop: false,
      shopCount: 0,
      hasGames: false,
      gameCount: 0,
    });
    expect(withDueDose.find((l) => l.id === 'core.health')?.badge).toBe('Due');

    // 3. Dojo resolves Dojo Training & Classes and never Furnish/Kitchen
    const dojo = g.place('eastfield.dojo');
    g.emit('move', { who: g.player.id, to: dojo.id });
    const dojoLaunchers = resolveActionLaunchers({
      game: g,
      place: dojo,
      room: roomsOfPlace(dojo)[0] ?? null,
      spot: null,
      surface: 'act',
      hasShop: false,
      shopCount: 0,
      hasGames: false,
      gameCount: 0,
    });
    expect(dojoLaunchers.find((l) => l.id === 'core.train')?.label).toBe('Dojo Training & Classes…');
    expect(dojoLaunchers.find((l) => l.id === 'core.kitchen')).toBeUndefined();
    expect(dojoLaunchers.find((l) => l.id === 'core.furnish')).toBeUndefined();

    // 4. Anti-collision guard: NO launcher label on 'act' surface across ANY place/room starts with any category name
    for (const place of Object.values(g.world.places)) {
      g.emit('move', { who: g.player.id, to: place.id });
      const rooms = roomsOfPlace(place);
      const roomList = rooms.length ? rooms : [null];
      for (const room of roomList) {
        const spot = room ? (spotsOfRoom(room)[0] ?? null) : null;
        const resolved = resolveActionLaunchers({
          game: g,
          place,
          room,
          spot,
          surface: 'act',
          hasShop: true,
          shopCount: 5,
          hasGames: true,
          gameCount: 2,
        });
        for (const l of resolved) {
          for (const cat of categoryNames) {
            expect(l.label.startsWith(cat + ' ') || l.label === cat, `Launcher "${l.label}" at ${place.id} must not shadow category "${cat}"`).toBe(
              false,
            );
          }
        }
      }
    }
  });

  it('allows third-party mods to register custom action categories and custom modal launchers', () => {
    const customMod: ModDefinition = {
      id: 'test-custom-nav',
      name: 'Custom Nav Mod',
      version: '0.1.0',
      loadAfter: ['core-life'],
      setup(api) {
        registerActionCategory(api, {
          id: 'Crafting',
          group: 'living',
          order: 95,
          description: 'Woodworking and DIY crafting',
        });
        registerActionLauncher(api, {
          id: 'custom.workbench',
          group: 'venue',
          priority: 15,
          resolve(ctx) {
            if (ctx.place.id !== ctx.game.player.homeId) return null;
            return {
              label: 'Open Workbench…',
              subtitle: 'Craft tools & upgrades',
              target: { kind: 'furnish' },
            };
          },
        });
      },
    };

    const g = createCityGame([customMod]);
    const order = resolveActionCategoryOrder(g);
    expect(order.indexOf('Crafting')).toBeGreaterThan(order.indexOf('Leisure'));
    expect(order.indexOf('Crafting')).toBeLessThan(order.indexOf('Games'));

    const home = g.place(g.player.homeId!);
    g.emit('move', { who: g.player.id, to: home.id });
    const resolved = resolveActionLaunchers({
      game: g,
      place: home,
      room: null,
      spot: null,
      surface: 'act',
      hasShop: false,
      shopCount: 0,
      hasGames: false,
      gameCount: 0,
    });
    const wb = resolved.find((l) => l.id === 'custom.workbench');
    expect(wb?.label).toBe('Open Workbench…');
    expect(resolved.indexOf(wb!)).toBeLessThan(resolved.findIndex((l) => l.id === 'core.train'));
  });
});
