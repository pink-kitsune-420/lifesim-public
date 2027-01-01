import { describe, expect, it } from 'vitest';
import {
  boardItem,
  BUNDLED_MODS,
  DEFAULT_MODS,
  deckItem,
  enterRoom,
  footprintOf,
  freeSpot,
  groundPiles,
  matchOf,
  needsEquipment,
  placeFurnitureInRoom,
  pokerSetItem,
  putOnSurface,
  thingsToPutOn,
  type Surface,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { launchActivityStation } from '../src/lib/world/activity-stations';
import { interactablesNear } from '../src/lib/world/interactables';
import { itemLook } from '../src/lib/world/item-parts';
import { surfacesOf } from '../src/lib/world/surfaces';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = () => Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Jordan', pronouns: 'she', age: 24 } });
const give = (g: Game, item: string, qty = 1) => g.emit('item.add', { who: g.player.id, item, qty });
const table = (ctrl: WorldController): Surface => ctrl.getSurfaces().find((s) => s.label === 'Table')!;
/** Stand at it and put something on. */
function put(g: Game, ctrl: WorldController, s: Surface, item: string) {
  ctrl.goTo(s.x, s.z + s.d / 2 + 0.4);
  recordWorldPosition(g);
  return putOnSurface(g, s, item, ctrl.getPlayer());
}

describe('flat tops', () => {
  const top: Surface = { id: 't', label: 'Table', x: 0, z: 0, w: 0.8, d: 0.6, y: 0.75, fixed: [] };
  const fill = (size: number, first: { x: number; z: number; w: number; d: number }[] = []) => {
    const taken = [...first];
    for (let i = 0; i < 100; i++) {
      const at = freeSpot(top, size, taken, { x: 0, z: 1 });
      if (!at) break;
      for (const t of taken)
        expect(Math.max(Math.abs(t.x - at.x) - (t.w + size) / 2, Math.abs(t.z - at.z) - (t.d + size) / 2)).toBeGreaterThan(-0.02);
      expect(Math.abs(at.x) + size / 2).toBeLessThanOrEqual(0.41);
      taken.push({ ...at, w: size, d: size });
    }
    return taken.length - first.length;
  };

  it('hold several small things or one big one', () => {
    expect(fill(0.2)).toBeGreaterThanOrEqual(6);
    expect(fill(0.56)).toBe(1);
    // A big one takes most of the table, but a small thing can still squeeze in beside it.
    expect(fill(0.56, [{ x: 0, z: 0, w: 0.2, d: 0.2 }])).toBe(0);
    expect(freeSpot(top, 1, [], top)).toBeNull();
  });

  it('keep what is built on them clear, and nothing hangs over a round edge', () => {
    expect(freeSpot({ ...top, fixed: [{ x: 0, z: 0, w: 0.8, d: 0.6 }] }, 0.14, [], top)).toBeNull();
    const round: Surface = { ...top, w: 0.8, d: 0.8, round: true };
    const at = freeSpot(round, 0.2, [], { x: 5, z: 5 })!;
    expect(Math.hypot(at.x, at.z) + 0.1).toBeLessThanOrEqual(0.402);
  });
});

describe('putting things on tables', () => {
  it('a chess set makes any table the place to play, and it survives saving', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    const s = table(ctrl);
    expect(s).toBeTruthy();
    expect(ctrl.getZone().stations.some((t) => t.kind === 'chess')).toBe(false);
    expect(needsEquipment(g, boardItem)).not.toBe(true);

    give(g, boardItem);
    const offer = () => interactablesNear(g, ctrl);
    ctrl.goTo(s.x, s.z + s.d / 2 + 0.4);
    expect(offer().some((i) => i.kind === 'surface')).toBe(true);
    expect(put(g, ctrl, s, boardItem)).toBeNull();
    ctrl.syncFromGame(false);

    // Out of the bag, still counts as owning one, and drawn on top of the table rather than on the floor.
    expect(g.has(g.player.id, boardItem)).toBe(0);
    expect(needsEquipment(g, boardItem)).toBe(true);
    const thing = ctrl.getLooseThings().find((t) => t.kind === 'item')!;
    expect(thing.y).toBe(s.y);
    expect(thing.parts.length).toBeGreaterThan(30);
    const play = offer().find((i) => i.station?.kind === 'chess')!;
    expect(play).toMatchObject({ verb: 'Play', blocked: null });
    expect(play.station!.posture).toBe('sit');

    const loaded = Game.load(content, g.save()).game;
    const later = new WorldController(loaded);
    expect(later.getZone().stations.filter((t) => t.kind === 'chess')).toHaveLength(1);
    expect(later.getLooseThings().find((t) => t.kind === 'item')).toMatchObject({ x: thing.x, y: thing.y, z: thing.z });
    launchActivityStation(
      loaded,
      later.getZone().stations.find((t) => t.kind === 'chess')!,
    );
    expect(matchOf(loaded)?.definition).toBe('standard-chess');

    // Picked up again, it's just a table.
    const pick = g.options(g.player.id, { action: 'core-life.pick-up' });
    expect(g.perform(pick[0]!.key).ok).toBe(true);
    ctrl.syncFromGame(false);
    expect(g.has(g.player.id, boardItem)).toBe(1);
    expect(ctrl.getZone().stations.some((t) => t.kind === 'chess')).toBe(false);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('leaving a doorway is not going through it', () => {
    const g = newGame();
    const ctrl = new WorldController(g);
    ctrl.goInside();
    const [kitchen, bedroom] = ctrl.getZone().portals;
    ctrl.goTo(kitchen!.x - 0.3, kitchen!.z);
    for (let i = 0; i < 15; i++) ctrl.step(0.1, {});
    ctrl.setWalkTarget(bedroom!.x, bedroom!.z);
    let used: string | undefined;
    for (let i = 0; i < 100 && !used; i++) used = ctrl.step(0.1, {}).portalTriggered?.id;
    expect(used).toBe(bedroom!.id);
  });

  it('cards or a poker set both make a poker table', () => {
    for (const item of [deckItem, pokerSetItem]) {
      const g = newGame();
      give(g, item);
      const ctrl = new WorldController(g);
      expect(needsEquipment(g, deckItem)).toBe(true);
      expect(put(g, ctrl, table(ctrl), item)).toBeNull();
      ctrl.syncFromGame(false);
      expect(ctrl.getZone().stations.filter((t) => t.kind === 'poker')).toHaveLength(1);
    }
  });

  it('says when there is no room or it is too big, and changes nothing', () => {
    const g = newGame();
    const small = content.items.all().find((i) => footprintOf(i) === 0.2 && !i.tags.includes('garment') && !i.tags.includes('outfit'))!.id;
    const bulky = content.items.all().find((i) => footprintOf(i) === 1 && !i.tags.includes('garment'))!.id;
    give(g, small, 40);
    give(g, bulky);
    const ctrl = new WorldController(g);
    const s = table(ctrl);
    expect(put(g, ctrl, s, bulky)).toBe('Too big for this.');
    let n = 0;
    while (n < 40 && put(g, ctrl, s, small) === null) n++;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThan(40);
    expect(groundPiles(g)).toHaveLength(n);
    expect(g.has(g.player.id, small)).toBe(40 - n);
    expect(thingsToPutOn(g, s).find((c) => c.item === small)?.blocked).toBe('No room left.');
    expect(put(g, ctrl, s, 'not-a-thing')).toContain("don't have");
  });

  it('furniture taken away leaves its things on the floor', () => {
    const g = newGame();
    give(g, 'side-table');
    give(g, boardItem);
    const home = g.player.location;
    expect(placeFurnitureInRoom(g, g.player.id, home, 'side-table').ok).toBe(true);
    const ctrl = new WorldController(g);
    const s = ctrl.getSurfaces().find((t) => t.label === 'Small side table')!;
    expect(put(g, ctrl, s, boardItem)).toBeNull();
    g.emit('home.unfurnish', { place: home, item: 'side-table' });
    ctrl.syncFromGame(false);
    const thing = ctrl.getLooseThings().find((t) => t.kind === 'item')!;
    // The floor of a house is a step up from the street.
    expect(thing.y).toBeCloseTo(ctrl.getRoomNow()!.mid.y, 6);
    expect(thing.on).toBeUndefined();
    expect(ctrl.getZone().stations.some((t) => t.kind === 'chess')).toBe(false);
  });

  it('bought tables and counters stand in the room and can be used', () => {
    const g = newGame();
    const home = g.player.location;
    for (const id of ['side-table', 'dining-table', 'kitchen-island']) {
      give(g, id);
      expect(placeFurnitureInRoom(g, g.player.id, home, id).ok).toBe(true);
    }
    const labels = () => new WorldController(g).getSurfaces().map((s) => s.label);
    expect(labels()).toEqual(expect.arrayContaining(['Small side table', 'Oak dining table']));
    enterRoom(g, home, 'kitchen');
    expect(labels()).toEqual(expect.arrayContaining(['Kitchen table', 'Kitchen island']));
  });

  it('every room with furniture gives usable tops, and everything has a look', () => {
    const g = newGame();
    for (const item of content.items.all()) {
      const look = itemLook(item, item.id);
      expect(look.parts.length).toBeGreaterThan(0);
      for (const p of look.parts) expect(Math.abs(p.x) + p.w / 2).toBeLessThanOrEqual(look.size * 0.62);
    }
    const ctrl = new WorldController(g);
    for (const s of surfacesOf(ctrl.getZone().plan)) if (s.label === 'Table') expect(freeSpot(s, 0.36, [], s)).not.toBeNull();
  });
});
