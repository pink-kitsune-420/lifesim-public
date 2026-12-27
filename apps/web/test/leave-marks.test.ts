import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, enterRoom, spill, stainsOf, tintedBySpills } from '@lifesim/bundled';
import { bleedFrom, SeenStains, Trail } from '../src/lib/world/leave-marks';
import { WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const living = () => {
  const g = Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! } as never);
  enterRoom(g, g.player.homeId!, 'living');
  const ctrl = new WorldController(g);
  const me = ctrl.getPlayer();
  const modRoom = ctrl.isOutside ? ctrl.getOpenWorld().houseAt(me.x, me.z, me.y) : null;
  const b = modRoom ? { minX: modRoom.minX, maxX: modRoom.maxX, minZ: modRoom.minZ, maxZ: modRoom.maxZ, heightM: 3 } : ctrl.getZone().bounds;
  return { g, ctrl, b };
};

describe('where blood goes', () => {
  it('is onto the wall behind, whichever way the shot came from', () => {
    const { g, ctrl, b } = living();
    const inset = 1;
    const ways = [
      { at: { x: b.maxX - inset, z: b.maxZ - 0.4 }, dir: 0, face: '-x' },
      { at: { x: b.minX + inset, z: b.maxZ - 0.4 }, dir: Math.PI, face: 'x' },
      { at: { x: b.maxX - inset, z: b.maxZ - inset }, dir: Math.PI / 2, face: '-z' },
    ];
    for (const w of ways) {
      bleedFrom(g, ctrl, g.player.id, { ...w.at, y: 1.9 }, w.dir, 2, true);
      const mark = stainsOf(g.world).at(-1)!;
      expect(mark).toMatchObject({ shape: 'spray', face: w.face, room: 'living', place: g.player.homeId });
      expect(mark.y).toBeGreaterThan(1.5);
    }
  });

  it('is onto the floor when there is nothing behind', () => {
    const { g, ctrl, b } = living();
    bleedFrom(g, ctrl, g.player.id, { x: b.minX + 0.5, y: 1.9, z: b.maxZ - 0.4 }, 0, 2, true);
    const mark = stainsOf(g.world).at(-1)!;
    expect(mark.face).toBeUndefined();
    expect(mark.x).toBeGreaterThan(b.minX + 0.5);
  });

  it('is shown in that room only, and as one list until something changes', () => {
    const { g, ctrl } = living();
    const seen = new SeenStains();
    const nothing = seen.of(g, ctrl);
    expect(nothing).toEqual([]);
    const mark = { x: 0, z: 1, r: 0.2, shape: 'drops' as const };
    spill(g, 'coffee', { place: g.player.homeId!, room: 'living' }, [mark]);
    spill(g, 'coffee', { place: g.player.homeId!, room: 'kitchen' }, [mark]);
    spill(g, 'coffee', { place: g.player.homeId!, room: null }, [mark]);
    const one = seen.of(g, ctrl);
    expect(one).toHaveLength(1);
    expect(seen.of(g, ctrl)).toBe(one);
    g.world.time += 60;
    expect(seen.of(g, ctrl)[0]!.c).not.toBe(one[0]!.c);
  });
});

it('leaves water behind whoever walks about indoors wet through, and nothing behind anyone dry', () => {
  const { g, ctrl } = living();
  const trail = new Trail();
  const walk = () => {
    let left = 0;
    for (let i = 0; i < 80; i++) {
      ctrl.step(0.1, { moveX: i % 40 < 20 ? 1 : -1, moveZ: 0 });
      const drop = trail.due(g, ctrl);
      if (drop) left++;
      drop?.();
    }
    return left;
  };
  expect(walk()).toBe(0);
  g.addCondition(g.player.id, 'rain-soaked', 3);
  expect(walk()).toBeGreaterThan(0);
  expect(new Set(stainsOf(g.world).map((s) => s.liquid))).toEqual(new Set(['water']));
});

it('tints the clothes of figures too simple for spots', () => {
  const clean = { top: '#ffffff', bottom: '#ffffff' } as Parameters<typeof tintedBySpills>[0];
  expect(tintedBySpills(clean)).toBe(clean);
  expect(tintedBySpills({ ...clean, stains: [{ color: '#000000', much: 1 }] }).top).not.toBe('#ffffff');
});
