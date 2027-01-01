import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, groundPiles, putOnSurface } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { paintTilted } from '../src/components/world/paint-tilt-2d';
import type { StandingPiece } from '../src/lib/world/arranged-room';
import type { MovingPiece } from '../src/lib/world/room-pushing';
import type { Around } from '../src/lib/world/thing-physics';
import { itemLook } from '../src/lib/world/item-parts';
import { solidityOf } from '../src/lib/world/thing-solids';
import { ball, box, cyl } from '../src/lib/world/prop-parts';
import { both, lieOf, partFaces, turnedBy, yawed } from '../src/lib/world/tilted';
import { recordWorldPosition, settlePushing, WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (physics = 'real') => {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
    options: { 'core-life.physics': physics, 'home.arrange-where': 'anywhere' },
  });
  const ctrl = new WorldController(game);
  return { game, ctrl, me: (ctrl as unknown as { player: WorldActorState }).player };
};
type Life = ReturnType<typeof life>;
const tick = (l: Life, seconds: number, go?: { x: number; z: number }) => {
  for (let i = 0; i < seconds * 60; i++) l.ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z } : {});
};
/** Put something they carry down in front of them, as the game does it. */
function drop(l: Life, item: string): string {
  const had = new Set(groundPiles(l.game).map((p) => p.id));
  l.game.emit('item.add', { who: l.game.player.id, item, qty: 1 });
  recordWorldPosition(l.game);
  expect(l.game.perform(`core-life.put-down||${item}`).ok).toBe(true);
  return groundPiles(l.game).find((p) => !had.has(p.id))!.id;
}
const thing = (l: Life, id: string) => l.ctrl.getLooseThings().find((t) => t.kind === 'item' && t.id === id)!;
const pile = (l: Life, id: string) => groundPiles(l.game).find((p) => p.id === id)!;

describe('how things lie', () => {
  const cup = [cyl(0, 0, 0, 0.1, 0.12, '#ffffff'), box(0.06, 0.03, 0, 0.02, 0.06, 0.02, '#ffffff')];
  it('puts what has fallen over on the floor, whichever way it lies', () => {
    for (const q of [yawed(1), [0, 0, Math.SQRT1_2, Math.SQRT1_2], [0.5, 0.5, 0.5, 0.5], [1, 0, 0, 0]] as const) {
      const { lie, w, h, d } = lieOf(cup, [...q]);
      let [low, high] = [Infinity, -Infinity];
      for (const f of partFaces(cup))
        for (const { at } of f.faces)
          for (const p of at) {
            const [x, y, z] = turnedBy(lie.q, ...p);
            low = Math.min(low, y + lie.y);
            high = Math.max(high, y + lie.y);
            expect(Math.abs(x + lie.x)).toBeLessThanOrEqual(w / 2 + 1e-9);
            expect(Math.abs(z + lie.z)).toBeLessThanOrEqual(d / 2 + 1e-9);
          }
      expect(low).toBeCloseTo(0, 9);
      expect(high).toBeCloseTo(h, 9);
    }
  });
  it('has faces that all look outwards', () => {
    for (const f of partFaces(cup))
      for (const { at, n } of f.faces) {
        const m = [0, 1, 2].map((k) => at.reduce((s, p) => s + p[k]!, 0) / at.length - f.mid[k]!);
        expect(m[0]! * n[0] + m[1]! * n[1] + m[2]! * n[2]).toBeGreaterThan(0);
      }
  });
  it('turns one after the other', () => {
    const [a, b] = [yawed(0.7), [0, 0, Math.sin(0.4), Math.cos(0.4)] as [number, number, number, number]];
    const once = turnedBy(both(a, b), 1, 2, 3);
    turnedBy(a, ...turnedBy(b, 1, 2, 3)).forEach((v, i) => expect(v).toBeCloseTo(once[i]!, 9));
  });
  it('is drawn in two dimensions inside the box it fills', () => {
    const seen: [number, number][] = [];
    const at = (x: number, y: number) => void seen.push([x, y]);
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k) => (k === 'moveTo' || k === 'lineTo' ? at : (t[k as string] ?? (() => undefined))),
      set: (t, k, v) => ((t[k as string] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    const { lie, w, h, d } = lieOf(cup, [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    paintTilted(ctx, cup, { x: 2, y: 0.5, z: 1 }, lie, 0, { s: 100, ox: 0, oy: 0, kz: 0.5, ky: 0.85 }, { ink: null, daylight: 1 });
    expect(seen.length).toBeGreaterThan(20);
    for (const [x, y] of seen) {
      expect(Math.abs(x - 200)).toBeLessThanOrEqual((w / 2) * 100 + 1e-6);
      expect(y).toBeLessThanOrEqual((1 + d / 2) * 50 - 0.5 * 85 + 1e-6);
      expect(y).toBeGreaterThanOrEqual((1 - d / 2) * 50 - (0.5 + h) * 85 - 1e-6);
    }
  });
  it('draws things as what they come in, and so they roll or stay put like that', () => {
    const kind = (id: string) => solidityOf(itemLook(content.items.get(id), id, 1).parts).shapes[0]!.kind;
    for (const id of ['apple', 'pearl', 'ing.tomatoes']) expect(kind(id), id).toBe('ball');
    for (const id of ['ing.honey', 'ing.olive-oil', 'med.melatonin', 'eq.foam-roller']) expect(kind(id), id).toBe('prism');
    for (const id of ['ing.milk', 'umbrella', 'ing.eggs', 'toolbox', 'ing.flour', 'budget-smartphone']) expect(kind(id), id).toBe('box');
  });
  it('knows a ball, something round and a box by how they are drawn', () => {
    expect(solidityOf([ball(0, 0, 0, 0.2, '#fff')]).shapes[0]!.kind).toBe('ball');
    expect(solidityOf(cup).shapes[0]!.kind).toBe('prism');
    expect(solidityOf([box(0, 0, 0, 0.2, 0.05, 0.3, '#fff')]).shapes[0]!.kind).toBe('box');
  });
});

describe('loose things', () => {
  it.each(['apple', 'ing.milk', 'umbrella', 'ing.honey'])('fall out of their hands, come to rest and are saved once: %s', (item) => {
    const l = life();
    tick(l, 0.1);
    const id = drop(l, item);
    const before = l.game.log.length;
    tick(l, 1 / 60);
    const high = thing(l, id).y;
    expect(high).toBeGreaterThan(0.5);
    tick(l, 0.25);
    expect(thing(l, id).y).toBeLessThan(high - 0.1);
    for (let i = 0; i < 12 && !l.ctrl.getTumbling().ripe; i++) tick(l, 0.5);
    expect(l.ctrl.getTumbling().ripe).toBe(true);
    const shown = thing(l, id);
    expect(l.game.log.length).toBe(before);
    l.ctrl.getTumbling().settle();
    expect(l.game.log.length).toBe(before + 1);
    l.ctrl.syncFromGame(false);
    const now = thing(l, id);
    for (const k of ['x', 'y', 'z'] as const) expect(now[k]).toBeCloseTo(shown[k], 2);
    expect(now.h).toBeCloseTo(shown.h, 2);
    expect(now.y - l.ctrl.getRoomNow()!.mid.y).toBeCloseTo(0, 1);
    expect(l.ctrl.getTumbling().active).toBe(false);
  });
  it('cost nothing and say nothing until something touches them', () => {
    const l = life();
    const id = drop(l, 'apple');
    tick(l, 1);
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(pile(l, id).y).toBeUndefined();
  });
  it('are kicked along by whoever walks into them, and stay in the room', () => {
    const l = life();
    tick(l, 0.1);
    const id = drop(l, 'apple');
    tick(l, 3);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    const was = thing(l, id);
    const far = Math.hypot(was.x - l.me.x, was.z - l.me.z);
    const go = { x: (was.x - l.me.x) / far, z: (was.z - l.me.z) / far };
    tick(l, 1.5, go);
    tick(l, 4);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    const now = thing(l, id);
    expect(Math.hypot(now.x - was.x, now.z - was.z)).toBeGreaterThan(0.1);
    const room = l.ctrl.getRoomNow()!;
    expect(Math.abs(now.x - room.mid.x)).toBeLessThan(room.w / 2);
    expect(Math.abs(now.z - room.mid.z)).toBeLessThan(room.d / 2);
  });
  it('fall on the ground out of doors, and lie there for everybody', () => {
    const l = life();
    const open = l.ctrl.getOpenWorld();
    const door = open.doorOf(l.game.player.location)!;
    const out = open.nearestFree(door.x, door.z + 4, 0.6);
    Object.assign(l.me, { ...out, y: open.groundAt(out.x, out.z), vx: 0, vz: 0, posture: 'stand', yawRad: 0 });
    Object.assign((l.ctrl as unknown as { outside: object }).outside, { ...out, up: 0 });
    tick(l, 0.2);
    const id = drop(l, 'ing.olive-oil');
    tick(l, 4);
    expect(l.ctrl.getTumbling().ripe).toBe(true);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    const now = thing(l, id);
    expect(pile(l, id).tilt).toBeDefined();
    expect(now.y - open.groundAt(now.x, now.z)).toBeCloseTo(0, 1);
  });
  it('pile up without sinking into each other, and a replay ends with the same room', () => {
    const l = life();
    tick(l, 0.1);
    const ids = Array.from({ length: 20 }, (_, i) => {
      const id = drop(l, ['apple', 'ing.milk', 'ing.honey', 'ing.eggs'][i % 4]!);
      tick(l, 0.1);
      return id;
    });
    expect(new Set(ids).size).toBe(20);
    tick(l, 8);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    const floor = l.ctrl.getRoomNow()!.mid.y;
    for (const id of ids) {
      expect(thing(l, id).y).toBeGreaterThan(floor - 0.02);
      expect(thing(l, id).y).toBeLessThan(floor + 1);
    }
    expect(Game.replay(content, l.game.log).world.flags.groundItems).toEqual(l.game.world.flags.groundItems);
  });
  it('stay where they are put when a world has no physics', () => {
    const l = life('still');
    tick(l, 0.1);
    const id = drop(l, 'apple');
    tick(l, 1);
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(thing(l, id).y).toBeCloseTo(l.ctrl.getRoomNow()!.mid.y, 3);
  });
  it('land the same way every time', () => {
    const run = () => {
      const l = life();
      tick(l, 0.1);
      const id = drop(l, 'apple');
      tick(l, 3);
      settlePushing(l.game);
      return JSON.stringify(pile(l, id));
    };
    expect(run()).toBe(run());
  });
});

describe('furniture and what is on it', () => {
  /** A piece with a top that somebody can push, with a thing on it. */
  const laden = (item: string) => {
    const l = life();
    const room = l.ctrl.getRoomNow()!;
    const surface = l.ctrl
      .getSurfaces()
      .find((s) => room.standing.some((p) => !p.fixed && Math.hypot(p.x + room.mid.x - s.x, p.z + room.mid.z - s.z) < 0.1))!;
    expect(surface).toBeDefined();
    const piece = room.standing.find((p) => Math.hypot(p.x + room.mid.x - surface.x, p.z + room.mid.z - surface.z) < 0.1)!;
    l.game.emit('item.add', { who: l.game.player.id, item, qty: 1 });
    expect(putOnSurface(l.game, surface, item, { x: l.me.x, z: l.me.z })).toBe(null);
    l.ctrl.syncFromGame(false);
    const id = groundPiles(l.game).at(-1)!.id;
    return { l, piece, id, room, surface };
  };
  const moving = (piece: StandingPiece, x: number, vx: number): MovingPiece => ({
    piece,
    x: piece.x + x,
    z: piece.z,
    turn: piece.turn,
    up: 0,
    vx,
    vz: 0,
    spin: 0,
    steady: false,
  });
  const run = (speeds: (t: number) => number, seconds: number) => {
    const { l, piece, id, room, surface } = laden('ing.milk');
    const tumbling = l.ctrl.getTumbling();
    const around = (l.ctrl as unknown as { aroundThings(): Around }).aroundThings.bind(l.ctrl);
    const list = l.ctrl.getLooseThings();
    const start = list.find((t) => t.id === id)!;
    let x = 0;
    for (let i = 0; i < seconds * 60; i++) {
      const v = speeds(i / 60);
      x += v / 60;
      tumbling.step(1 / 60, list, around, null, [moving(piece, x, v)], l.ctrl.getZone().zoneId);
    }
    for (let i = 0; i < 240; i++) tumbling.step(1 / 60, list, around, null, [], l.ctrl.getZone().zoneId);
    const end = tumbling.showing(list).find((t) => t.id === id)!;
    return { start, end, x, room, surface };
  };
  it('goes along with a table that is moved gently', () => {
    const { start, end, x } = run((t) => Math.min(0.3, t * 0.6), 1);
    // Nothing jerked it, so there was nothing to work out: the furniture takes it along by itself.
    expect(x).toBeGreaterThan(0.15);
    expect(end).toBe(start);
  });
  it('is left behind and falls when the table is jerked away', () => {
    const { start, end, surface, room } = run((t) => (t < 0.45 ? 4 : 0), 0.5);
    expect(start.y).toBeCloseTo(surface.y, 2);
    expect(end.y - room.mid.y).toBeLessThan(0.1);
    expect(end.x).toBeLessThan(start.x + 1);
  });
});

describe('what it costs', () => {
  it('is nothing to speak of while nothing moves, and little while everything does', () => {
    const l = life();
    tick(l, 0.1);
    for (let i = 0; i < 20; i++) drop(l, ['apple', 'ing.milk', 'ing.honey', 'ing.eggs'][i % 4]!);
    const took = (n: number) => {
      const list = l.ctrl.getLooseThings();
      const around = (l.ctrl as unknown as { aroundThings(): Around }).aroundThings.bind(l.ctrl);
      const where = l.ctrl.isOutside ? '' : l.ctrl.getZone().zoneId;
      const each = Array.from({ length: n }, () => {
        const from = performance.now();
        l.ctrl.getTumbling().step(1 / 60, list, around, null, [], where);
        return performance.now() - from;
      });
      return each.sort((a, b) => a - b)[Math.floor(n / 2)]!;
    };
    // All of them have just been let go of.
    tick(l, 1 / 60);
    expect(l.ctrl.getTumbling().active).toBe(true);
    const busy = took(40);
    expect(l.ctrl.getTumbling().ripe).toBe(false);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    tick(l, 0.1);
    expect(l.ctrl.getTumbling().active).toBe(false);
    const still = took(300);
    // Generous: other tests run at the same time.
    expect(busy).toBeLessThan(15);
    expect(still).toBeLessThan(0.2);
  });
});
