import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  blueprintFor,
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  groundPiles,
  loosen,
  modsForSetting,
  newHouse,
  roomsOfPlace,
  SMALL_KINDS,
  smallGone,
  smallGoneMark,
  smallKindOf,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { SolidPhysics } from '../src/lib/physics/solid';
import { furnishHouse } from '../src/lib/world/house-furnish';
import { buildModularInterior } from '../src/lib/world/modular-building';
import { inFront } from '../src/lib/world/hands-on';
import { buildProp, DEFAULT_PROP_COLORS, type PropKind, type PropPart } from '../src/lib/world/prop-parts';
import { boardsOf, cleared, goneNow, lookOf, smallIn, without } from '../src/lib/world/small-parts';
import type { LooseThing } from '../src/lib/world/street-things';
import { recordWorldPosition, WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const SRC = `${import.meta.dirname}/../src/lib/world/`;
const FILES = ['prop-parts', 'era-props', 'medieval-props', 'future-props', 'ruined-props', 'space-props', 'storey-props', 'climate-props', 'range-props', 'water-props']; // prettier-ignore
const kinds = [...new Set(FILES.flatMap((f) => [...readFileSync(`${SRC}${f}.ts`, 'utf8').matchAll(/case '([a-z-]+)'/g)].map((m) => m[1]!)))];
const KITS = [undefined, 'medieval', 'ruined', 'lunar', 'fey', 'otherworld', 'sci-fi', 'station', 'primitive', 'industrial', 'arcane', 'solarpunk', 'victorian']; // prettier-ignore
const drawn = (kind: string, kit?: string): PropPart[] => {
  try {
    return buildProp(kind as PropKind, 1.2, 0.6, { ...DEFAULT_PROP_COLORS, ...(kit ? { kit: kit as never } : {}) }, 1) ?? [];
  } catch {
    return [];
  }
};

/**
 * Small, and on top of something, but nothing anybody could take away. Whoever draws something new that ends up here:
 * either give it a name with `bit()`, or add its kind to the right line.
 */
const FIXED = new Set([
  // Taps, urns, tills, scales and burners are part of what they are on; basins are built in.
  ...['cafe-counter', 'bar-counter', 'shop-counter', 'stove', 'sink', 'toilet', 'vanity', 'cell-basin', 'tv', 'console'],
  // Upholstery, arms and posts.
  ...['sofa', 'chair', 'coil-cushion', 'treadmill', 'stall', 'picture', 'floor-lamp', 'pendant', 'game-table'],
  // Fire, and what it burns in.
  ...['fireplace-lit', 'brazier-lit', 'forge'],
  // Plants, and what grows in them.
  ...['plant', 'planter', 'birch', 'stump', 'reeds', 'bouquet'],
  // Heavy, or out of doors.
  ...['car', 'dead-car', 'law-post', 'market-stall', 'cart', 'scarecrow', 'barrels', 'sacks', 'anvil', 'shuttle', 'ley-stone', 'surface-rover', 'ley-carriage', 'tomb', 'kegs', 'target', 'settling-tank', 'hydrant', 'eco-standpipe', 'arcane-cistern', 'street-barrier', 'sewer-blockage', 'privy-cesspit'], // prettier-ignore
]);

describe('the small things on furniture', () => {
  it('have a name wherever they are drawn', () => {
    const forgotten = new Set<string>();
    for (const kind of kinds)
      for (const kit of KITS) {
        const parts = drawn(kind, kit);
        for (const p of parts) {
          if (p.bit || !['box', 'cyl', 'ball', 'limb', 'rock'].includes(p.s) || p.y < 0.2) continue;
          if (Math.max(p.w, p.d, p.h) > 0.5 || p.w * p.d * p.h < 1e-6) continue;
          const on = (q: PropPart) =>
            q !== p && !q.bit && Math.abs(p.y - (q.y + q.h)) < 0.025 && q.w * q.d > p.w * p.d * 1.5 && Math.abs(p.x - q.x) <= q.w / 2 && Math.abs(p.z - q.z) <= q.d / 2; // prettier-ignore
          if (!FIXED.has(kind) && parts.some(on)) forgotten.add(`${kind} (${kit ?? 'modern'})`);
        }
      }
    expect([...forgotten]).toEqual([]);
  });
  it('are of a kind the game knows, one thing each, and small', () => {
    for (const kind of kinds)
      for (const kit of KITS) {
        const parts = drawn(kind, kit);
        for (const s of smallIn(parts)) {
          const what = `${kind} (${kit ?? 'modern'}) ${s.bit}`;
          expect(s.bit, what).toMatch(/^[a-z]+\.\d+$/);
          expect(SMALL_KINDS, what).toContain(smallKindOf(s.bit));
          expect(Math.max(s.w, s.h, s.d), what).toBeLessThan(1.05);
          // Its parts belong together: no second one of the same name somewhere else.
          const sum = s.parts.reduce((n, p) => n + p.w * p.h * p.d, 0);
          expect(s.w * s.h * s.d, what).toBeLessThan(Math.max(sum * 14, 0.002));
        }
      }
  });
  it('are drawn as before, and furniture without them is the rest of it', () => {
    const parts = drawn('desk');
    const small = smallIn(parts);
    expect(small.map((s) => s.bit)).toEqual(['screen.1', 'keyboard.1', 'mug.1']);
    for (const s of small)
      s.parts.forEach((p, i) => {
        const was = parts.filter((q) => q.bit === s.bit)[i]!;
        expect([p.x + s.x, p.y + s.y, p.z + s.z]).toEqual([was.x, was.y, was.z].map((v) => expect.closeTo(v, 9)));
      });
    expect(without(parts, undefined)).toBe(parts);
    expect(without(parts, ['mug.1'])).toHaveLength(parts.length - 1);
    expect(boardsOf(drawn('wardrobe'))).toBeNull();
    expect(boardsOf(drawn('bookcase'))!.length).toBeGreaterThan(4);
  });
});

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (scenario = 'city.new-in-town', options: Record<string, string> = {}) => {
  const game = Game.create(content, scenario, { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'core-life.physics': 'real', ...options } }); // prettier-ignore
  const ctrl = new WorldController(game);
  return { game, ctrl, me: (ctrl as unknown as { player: WorldActorState }).player, hands: ctrl.getHands() };
};
type Life = ReturnType<typeof life>;
const tick = (l: Life, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) {
    l.ctrl.step(1 / 60, {});
    if (l.hands.due) l.hands.takeAlong();
    if (l.ctrl.getTumbling().ripe) l.ctrl.getTumbling().settle();
  }
};
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);
const near = (l: Life, t: LooseThing) => {
  const mid = l.ctrl.getRoomNow()!.mid;
  const a = Math.atan2(mid.x - t.x, mid.z - t.z);
  Object.assign(l.me, { x: t.x + Math.sin(a) * 0.5, z: t.z + Math.cos(a) * 0.5, yawRad: a + Math.PI });
  l.ctrl.step(1 / 60, {});
  recordWorldPosition(l.game);
};
describe('at home', () => {
  it('costs nothing and says nothing until something is touched', () => {
    const l = life();
    expect(l.ctrl.getSmallThings().length).toBeGreaterThan(3);
    const was = l.ctrl.getSmallThings();
    tick(l, 0.5);
    expect(l.ctrl.getSmallThings()).toBe(was);
    expect(smallGoneMark(l.game.world)).toBeUndefined();
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(l.ctrl.getLooseThings().some((t) => t.small)).toBe(false);
  });
  it('comes off its furniture exactly where it stood, and can be held and put down', () => {
    const l = life();
    const t = l.ctrl.getSmallThings()[0]!;
    const { place, room, piece, bit } = t.small!;
    near(l, t);
    const many = l.ctrl.getSmallThings().length;
    const own = l.ctrl.loosen(t)!;
    for (const a of ['x', 'y', 'z'] as const) expect(own[a]).toBeCloseTo(t[a], 2);
    expect(own.parts.map((p) => p.c)).toEqual(t.parts.map((p) => p.c));
    expect(smallGone(l.game.world, place, room)?.[piece]).toEqual([bit]);
    expect(l.ctrl.getSmallThings()).toHaveLength(many - 1);
    expect(l.hands.pickUp(own, l.ctrl.getHandsEnv())).toBeNull();
    tick(l, 0.6);
    expect(l.hands.thing()!.parts.map((p) => p.c)).toEqual(t.parts.map((p) => p.c));
    expect(l.hands.setDown()).toBeFalsy();
    tick(l, 2.5);
    const lies = groundPiles(l.game).find((p) => p.home?.bit === bit)!;
    expect(lies.look).toBeTruthy();
    replays(l.game);
    const again = Game.load(content, JSON.parse(JSON.stringify(l.game.save()))).game;
    expect(new WorldController(again).getSmallThings()).toHaveLength(many - 1);
  });
  it('is pushed off: drawn by itself while it falls, and saved once where it lies', () => {
    const l = life();
    const t = l.ctrl.getSmallThings().find((q) => q.y > 0.6) ?? l.ctrl.getSmallThings()[0]!;
    near(l, t);
    const all = l.ctrl.getSmallThings().length;
    const before = l.game.log.length;
    expect(l.hands.shove(t, l.ctrl.getHandsEnv(), { x: 3, z: 0 })).toBeNull();
    l.ctrl.step(1 / 60, {});
    l.ctrl.step(1 / 60, {});
    const { place, room, piece } = t.small!;
    const on = l.ctrl.getLooseThings().filter((q) => q.small);
    // Neither twice nor not at all.
    expect(on.length).toBeGreaterThan(0);
    expect(on.length + l.ctrl.getSmallThings().length).toBe(all);
    expect(goneNow(l.game.world, place)![room]![piece]).toContain(t.small!.bit);
    expect(l.game.log.length).toBe(before);
    tick(l, 4);
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(l.game.log.slice(before).filter((e) => e.type === 'world.small.loosen')).toHaveLength(1);
    expect(smallGone(l.game.world, place, room)![piece]).toContain(t.small!.bit);
    expect(l.ctrl.getLooseThings().some((q) => q.small)).toBe(false);
    replays(l.game);
  });
  it('is what they reach for when nothing else lies about', () => {
    const l = life();
    const t = l.ctrl.getSmallThings()[0]!;
    near(l, t);
    const at = (x: number, z: number): LooseThing => ({ ...t, x: l.me.x + x, z: l.me.z + z });
    l.me.yawRad = 0;
    const [ahead, behind, off] = [at(0.1, 0.7), at(0, -0.4), at(0, 3)];
    expect(inFront([behind, off, ahead], l.me)).toBe(ahead);
    expect(inFront([off, behind], l.me)).toBe(behind);
    expect(inFront([off], l.me)).toBeNull();
  });
});

describe('standing by itself', () => {
  // Drawn inside a shelf or each other, they would jump apart the moment anything touches them.
  for (const setting of ['city', 'aldermere', 'wrenfield'])
    it(`stays where it is drawn when the whole piece wakes up: ${setting}`, () => {
      const { content: own } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
      const game = Game.create(own, [...own.scenarios.all()][0]!.id, { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'core-life.physics': 'real' } }); // prettier-ignore
      const ctrl = new WorldController(game);
      const tried = new Set<string>();
      const jumped: string[] = [];
      for (const room of roomsOfPlace(game.world.places[game.player.location]!)) {
        ctrl.enterRoomById(room.id);
        const { mid } = ctrl.getRoomNow()!;
        Object.assign((ctrl as unknown as { player: WorldActorState }).player, { x: mid.x, z: mid.z });
        const all = ctrl.getSmallThings();
        for (const first of all) {
          const { piece } = first.small!;
          if (tried.has(piece)) continue;
          tried.add(piece);
          const loose = ctrl.getTumbling();
          loose.shove(first.id, { x: 0, z: 0 }, 50);
          ctrl.step(1 / 60, {});
          const { physics } = loose as unknown as { physics: SolidPhysics };
          const mine = all.filter((t) => t.small!.piece === piece && physics.bodies.has(t.id));
          expect(mine.length).toBeGreaterThan(0);
          const at = (t: LooseThing) => physics.bodies.get(t.id)!.pose();
          const was = mine.map(at);
          for (const t of mine) physics.wake(t.id);
          for (let i = 0; i < 60; i++) physics.step(1 / 60);
          mine.forEach((t, i) => {
            const [p, q] = [at(t), was[i]!];
            // A cushion that stands on its edge falls over, and that is all.
            if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 0.08) jumped.push(`${room.id} ${piece} ${t.small!.bit}`);
          });
          loose.stop();
        }
      }
      expect(tried.size).toBeGreaterThan(3);
      expect(jumped).toEqual([]);
    });
});

describe('in buildings one walks into', () => {
  const g = life().game;
  const bp = (kit: 'modern' | 'medieval', front: 'south' | 'north') => ({ ...blueprintFor({ id: `small:${kit}`, category: 'home', placeKind: 'home', kit, w: 11, d: 9, storeys: 2 }), front }); // prettier-ignore
  const house = () => {
    const fittings = { wiring: { part: 'x', done: true } } as const;
    const h = newHouse(g, g.player.id, { x: 80, z: 80, district: Object.keys(g.world.districts)[0]! }, BUILDING_BLUEPRINTS[0]!.build(g));
    return furnishHouse(g.world, { ...h, frame: { ...h.draft }, draft: {}, fittings }, { part: () => undefined, fall: 0, windows: 'glass', light: 'lamp', seed: 1, fittings }, 0); // prettier-ignore
  };
  for (const [name, build] of [
    ['a town home', () => buildModularInterior(bp('modern', 'south'), 30, 50, 0)],
    ['a mirrored town home', () => buildModularInterior(bp('modern', 'north'), 30, 50, 0)],
    ['a medieval town home', () => buildModularInterior(bp('medieval', 'south'), 30, 50, 0)],
    ['a built house', house],
  ] as const)
    it(`is gone from the drawing, and only there: ${name}`, () => {
      const made = build();
      const standing = made.standing!;
      const all = standing.flatMap((p) => (p.small ?? []).map((s) => ({ p, s })));
      expect(all.length).toBeGreaterThan(3);
      for (const { p, s } of all.filter((_, i) => i % 5 === 0)) {
        const place = `small.${name}.${p.roomId}.${p.key}.${s.bit}`;
        loosen(g, [{ home: { place, room: p.roomId, piece: p.key, bit: s.bit }, look: lookOf(s.parts), x: 0, y: 0, z: 0, tilt: [0, 0, 0, 1] }]);
        const now = cleared(made, goneNow(g.world, place));
        const pillows = (m: unknown) => (m as { throwPillows?: unknown[] }).throwPillows?.length ?? 0;
        expect(made.parts.length - now.parts.length + pillows(made) - pillows(now), `${p.key} ${s.bit}`).toBe(s.parts.length);
        expect(now.standing!.find((q) => q.key === p.key && q.roomId === p.roomId)!.small).toHaveLength(p.small!.length - 1);
      }
      expect(cleared(made, goneNow(g.world, 'nowhere'))).toBe(made);
      // Lifted or fallen over, a piece is drawn by itself: what has gone from it is gone there too.
      const { p, s } = all[0]!;
      const mine = made.parts.filter((q) => q.of?.room === p.roomId && q.of.key === p.key);
      const bits = { [p.roomId]: { [p.key]: [s.bit] } };
      const drawnAlone = cleared({ parts: [], lifted: [{ roomId: p.roomId, piece: { key: p.key }, parts: mine }] }, bits).lifted![0]!.parts;
      expect(drawnAlone.some((q) => q.bit === s.bit)).toBe(false);
      expect(mine.length - drawnAlone.length).toBe(mine.filter((q) => q.bit === s.bit).length);
    });
});
