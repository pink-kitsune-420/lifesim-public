import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  fallenIn,
  modsForSetting,
  readArrangement,
  roomLayout,
  toPiece,
  uprightOf,
  type RoomPiece,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { plainPiece, type StandingPiece } from '../src/lib/world/arranged-room';
import { footOf, tipForce, topples, runsInto } from '../src/lib/world/fallen-pieces';
import { heftOf } from '../src/lib/world/piece-weight';
import type { ThingPhysics } from '../src/lib/world/thing-physics';
import { settlePushing, WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
type Put = Partial<RoomPiece> & { of: string };
/** A flat with only these in its living room. */
const life = (pieces?: Put[], options: Record<string, string> = {}, strong = false) => {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
    options: { 'home.arrange-where': 'anywhere', ...(strong ? { 'home.pushing': 'easy' } : {}), ...options },
  });
  const ctrl = new WorldController(game);
  const room = () => ctrl.getRoomNow()!;
  if (pieces) {
    const all = pieces.map((p) => ({ key: p.of, x: 0, z: 0, turn: 0, w: 1, d: 0.5, ...p }));
    game.emit('home.arrange', { place: room().place, room: room().room, layout: { w: room().w, d: room().d, pieces: all } });
    ctrl.syncFromGame(true);
  }
  const me = (ctrl as unknown as { player: WorldActorState }).player;
  const piece = (key: string): StandingPiece => room().standing.find((p) => p.key === key)!;
  const steps = (seconds: number, go: { x: number; z: number } | null = null, sprint = false) => {
    for (let i = 0; i < seconds * 60; i++) ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z, sprint } : {});
  };
  /** In front of a piece, looking at it. */
  const face = (key: string, off = { x: 0, z: 1 }, far = 0.34) => {
    const p = piece(key);
    const { mid } = room();
    const [hx, hz] = [p.w / 2, p.d / 2];
    Object.assign(me, {
      x: mid.x + p.x + off.x * (hx + far),
      z: mid.z + p.z + off.z * (hz + far),
      vx: 0,
      vz: 0,
      posture: 'stand',
      yawRad: Math.atan2(-off.x, -off.z),
    });
    ctrl.step(1 / 60, {});
  };
  const calm = () => {
    steps(4);
    settlePushing(game);
    ctrl.syncFromGame(false);
  };
  return { game, ctrl, room, me, piece, steps, face, calm, tumbling: ctrl.getTumbling() as ThingPhysics };
};
type Life = ReturnType<typeof life>;
const wardrobe = { of: 'wardrobe', w: 1.1, d: 0.58 };
const replays = (l: Life) => expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);

describe('furniture that goes over', () => {
  it('is pushed over its far edge, lies there, is in the way, and a replay ends the same', () => {
    const l = life([wardrobe], {}, true);
    l.face('wardrobe');
    expect(l.ctrl.grabPiece()).toBe(true);
    expect(l.ctrl.pushOverPiece()).toBeNull();
    l.steps(0.4);
    expect(l.tumbling.has('wardrobe')).toBe(true);
    // It is on its way, and the game doesn't know yet.
    expect(roomLayout(l.game.world, l.room().place, l.room().room)!.pieces[0]!.fallen).toBeUndefined();
    l.calm();
    const p = l.piece('wardrobe');
    expect(p.fallen).toBeDefined();
    const foot = footOf(p)!;
    // On its back, away from who pushed it.
    expect(Math.max(foot.w, foot.d)).toBeGreaterThan(1.6);
    expect(foot.z).toBeLessThan(-0.6);
    const { mid } = l.room();
    expect(l.ctrl.getZone().clampPosition(mid.x + foot.x, mid.z + foot.z, 0.2)).not.toMatchObject({ x: mid.x + foot.x, z: mid.z + foot.z });
    const drawn = l.ctrl.getLooseThings().find((t) => t.kind === 'piece' && t.id === 'wardrobe')!;
    expect(drawn.lie).toBeDefined();
    expect(drawn.y).toBeCloseTo(mid.y, 1);
    expect(drawn.h).toBeLessThan(0.8);
    replays(l);
  });
  it('is no use to anybody while it lies there', () => {
    const l = life([], {}, true);
    l.game.emit('home.arrange', { place: l.room().place, room: l.room().room, layout: null });
    l.ctrl.syncFromGame(true);
    // The seats of a house are numbered in turn: without the number they are the same ones.
    const seats = () =>
      l.ctrl
        .getZone()
        .stations.map((s) => s.id.replace(/:\d+$/, ''))
        .filter((id) => id.includes(':living:') && id.endsWith(':seat'));
    const before = seats();
    const { place, room, w, d, standing } = l.room();
    const s = Math.SQRT1_2;
    const pieces = standing.map((p) => ({ ...plainPiece(p), ...(p.key === 'sofa' ? { fallen: { q: [-s, 0, 0, s], y: p.d / 2 } } : {}) }));
    l.game.emit('home.arrange', { place, room, layout: { w, d, pieces } } as never);
    l.ctrl.syncFromGame(true);
    const gone = before.filter((id) => !seats().includes(id));
    expect(before.length).toBeGreaterThan(3);
    expect(gone).toHaveLength(1);
    expect(gone[0]).toContain(':sofa:');
  });
  it('weighs less when what stood in it has gone', () => {
    const l = life([{ of: 'bookcase', w: 1, d: 0.35 }], {}, true);
    const kg = () => heftOf(l.game, l.room().place, l.piece('bookcase')).kg;
    const full = kg();
    l.face('bookcase');
    l.ctrl.grabPiece();
    l.ctrl.pushOverPiece();
    l.calm();
    expect(l.piece('bookcase').out).toBeGreaterThan(5);
    expect(kg()).toBeLessThan(full * 0.7);
  });
  it('is stood up again where there is room for it', () => {
    const l = life([wardrobe], {}, true);
    l.face('wardrobe');
    l.ctrl.grabPiece();
    l.ctrl.pushOverPiece();
    l.calm();
    const foot = footOf(l.piece('wardrobe'))!;
    const { mid } = l.room();
    Object.assign(l.me, { x: mid.x + foot.x + 0.95, z: mid.z + foot.z, yawRad: -Math.PI / 2 });
    l.steps(0.05);
    Object.assign(l.me, { yawRad: -Math.PI / 2 });
    expect(l.ctrl.pieceInReach()).toMatchObject({ key: 'wardrobe', fallen: true });
    expect(l.ctrl.standUpPiece()).toBeNull();
    l.calm();
    const p = l.piece('wardrobe');
    expect(p.fallen).toBeUndefined();
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.5);
    expect(Math.min(p.turn, 360 - p.turn)).toBeLessThan(2);
    replays(l);
  });
  it('can always be stood up from the menu, and the same way with words only', () => {
    const l = life([wardrobe], {}, true);
    l.face('wardrobe');
    l.ctrl.grabPiece();
    l.ctrl.pushOverPiece();
    l.calm();
    const [it] = fallenIn(l.game, l.room().place);
    expect(it).toMatchObject({ label: 'Wardrobe' });
    const action = l.game.options(l.game.player.id, { action: 'home.stand-up' })[0]!;
    expect(action.label).toBe('Stand up: Wardrobe');
    expect(l.game.perform(action.key).ok).toBe(true);
    l.ctrl.syncFromGame(false);
    expect(l.piece('wardrobe').fallen).toBeUndefined();
    replays(l);
  });
  it('takes strength: what is too heavy stays up and says why', () => {
    const l = life([{ of: 'fridge', w: 0.78, d: 0.68 }, { of: 'chair', x: 2, w: 0.48, d: 0.5 }]); // prettier-ignore
    l.face('chair');
    l.ctrl.grabPiece();
    expect(l.ctrl.getHolding()!.over).toBeNull();
    expect(tipForce(200, 1.8, 0.6)).toBeGreaterThan(tipForce(100, 1.8, 0.6));
    // Across its narrow side is easier than along its wide one.
    expect(tipForce(100, 1.8, 0.35)).toBeLessThan(tipForce(100, 1.8, 1));
    const heavy = life([{ of: 'weights', w: 1.1, d: 0.45 }]);
    heavy.face('weights', { x: 1, z: 0 });
    if (heavy.ctrl.grabPiece()) expect(heavy.ctrl.getHolding()!.over).toBeTruthy();
  });
  it('stays on its feet in worlds and places where it should', () => {
    const calm = life([wardrobe, { of: 'chair', x: 2, w: 0.48, d: 0.5 }], { 'core-life.physics': 'easy' }, true);
    calm.face('wardrobe');
    calm.ctrl.grabPiece();
    expect(calm.ctrl.pushOverPiece()).toMatch(/stay on their feet/);
    const off = life([wardrobe], { 'home.pushing': 'off' });
    off.face('wardrobe');
    expect(off.ctrl.grabPiece()).toBe(false);
  });
  it('takes what stands on it down with it, and a row goes over like dominoes', () => {
    const row = [0, 1, 2].map((i) => ({ key: `case-${i}`, of: 'bookcase', w: 1, d: 0.35, z: 1 - i * 1.1 }));
    const l = life(row, {}, true);
    l.face('case-0');
    l.ctrl.grabPiece();
    expect(l.ctrl.pushOverPiece()).toBeNull();
    l.calm();
    const over = row.filter((r) => l.piece(r.key).fallen || Math.abs(l.piece(r.key).z - r.z) > 0.03);
    expect(over.length).toBeGreaterThan(1);
    // Its books lie about, each of them once.
    const books = Object.values(l.game.world.flags.groundItems ?? {});
    expect(books.length).toBeGreaterThan(5);
    replays(l);
  });
});

describe('running into furniture and throwing it', () => {
  it('knocks over what is light and tall, and not a sofa', () => {
    expect(topples(5.5, 0.9, 0.5, runsInto(5.5, 4))).toBe(true);
    expect(topples(46, 0.85, 0.9, runsInto(46, 4))).toBe(false);
    const l = life([{ of: 'chair', w: 0.48, d: 0.5 }]);
    l.face('chair', { x: 0, z: 1 }, 0.36);
    Object.assign(l.me, { vz: -4 });
    for (let i = 0; i < 20; i++) l.ctrl.step(1 / 60, { moveX: 0, moveZ: -1, sprint: true });
    l.calm();
    expect(l.piece('chair').fallen).toBeDefined();
    replays(l);
  });
  it('flies as far as strength and weight allow, and stays in the room', () => {
    const thrown = (of: string, w: number, d: number, wait: number) => {
      const l = life([{ of, w, d, z: 3 }], {}, true);
      l.face(of);
      l.ctrl.grabPiece();
      expect(l.ctrl.liftPiece(), of).toBeNull();
      l.steps(0.4);
      expect(l.ctrl.windUpPiece()).toBeNull();
      l.steps(wait);
      l.ctrl.throwPiece();
      const from = l.piece(of);
      l.steps(0.1);
      expect(l.tumbling.active).toBe(true);
      l.calm();
      const p = l.piece(of);
      const { w: rw, d: rd } = l.room();
      const foot = footOf(p) ?? { ...p };
      expect(Math.abs(foot.x)).toBeLessThan(rw / 2);
      expect(Math.abs(foot.z)).toBeLessThan(rd / 2);
      replays(l);
      return from.z - foot.z;
    };
    const [gentle, hard] = [thrown('chair', 0.48, 0.5, 0.1), thrown('chair', 0.48, 0.5, 1.3)];
    expect(gentle).toBeGreaterThan(0.4);
    expect(hard).toBeGreaterThan(gentle + 0.5);
    expect(hard).toBeGreaterThan(thrown('nightstand', 0.45, 0.4, 1.3) - 1.5);
  });
});

describe('a room that was arranged at another size', () => {
  it('keeps what was pushed, and what has fallen over, where it is seen', () => {
    const l = life([{ of: 'sofa', x: -2, w: 1.9, d: 0.9 }], {}, true);
    const { place, room, w, d } = l.room();
    const all = [{ key: 'case', of: 'bookcase', x: 1, z: 0, turn: 0, w: 1, d: 0.35 }, { key: 'sofa', of: 'sofa', x: -2, z: -1, turn: 0, w: 1.9, d: 0.9 }]; // prettier-ignore
    l.game.emit('home.arrange', { place, room, layout: { w: w + 1, d: d + 1.4, pieces: all } });
    l.ctrl.syncFromGame(true);
    const sofa = l.piece('sofa');
    l.face('case');
    l.ctrl.grabPiece();
    expect(l.ctrl.pushOverPiece()).toBeNull();
    l.steps(4);
    const lies = l.ctrl.getLooseThings().find((t) => t.kind === 'piece')!;
    l.calm();
    expect(l.piece('case').fallen).toBeDefined();
    const now = l.ctrl.getLooseThings().find((t) => t.kind === 'piece')!;
    expect(Math.hypot(now.x - lies.x, now.z - lies.z)).toBeLessThan(0.01);
    expect(l.piece('sofa')).toMatchObject({ x: sofa.x, z: sofa.z });
    replays(l);
  });
  it('drops a fallen piece that rested on a table when the table is dragged away', () => {
    const s = Math.SQRT1_2;
    const l = life(
      [
        { of: 'table', key: 'table', x: 0, z: 0, w: 1.2, d: 0.8 },
        { of: 'chair', key: 'chair', x: 0, z: 0, w: 0.48, d: 0.5, fallen: { q: [-s, 0, 0, s], y: 1.0 } },
      ],
      {},
      true,
    );
    const tableH = l.piece('table').h;
    const place = l.room().place;
    const room = l.room().room;
    l.game.emit('home.arrange', {
      place,
      room,
      layout: {
        w: l.room().w,
        d: l.room().d,
        pieces: [
          { key: 'table', of: 'table', x: 0, z: 0, turn: 0, w: 1.2, d: 0.8 },
          { key: 'chair', of: 'chair', x: 0, z: 0, turn: 0, w: 0.48, d: 0.5, fallen: { q: [-s, 0, 0, s], y: tableH + 0.25 } },
        ],
      },
    });
    l.ctrl.syncFromGame(true);
    l.face('table', { x: -1, z: 0 }, 0.34);
    expect(l.ctrl.grabPiece()).toBe(true);
    l.steps(1.6, { x: 1, z: 0 });
    l.ctrl.getPushing().letGo();
    l.calm();
    expect(l.piece('table').x).toBeGreaterThan(0.8);
    expect(l.piece('chair').fallen?.y ?? 0).toBeLessThan(0.35);
    replays(l);
  });
});

describe('fallen furniture in files', () => {
  it('is read safely, and comes up over the edge it lies on', () => {
    const read = (fallen: unknown) =>
      readArrangement({ w: 5, d: 5, pieces: [{ of: 'chair', x: 0, z: 0, w: 0.5, d: 0.5, fallen }] }).arrangement!.pieces[0]!;
    expect(read({ q: [1, 0, 0, 1], y: 0.25 }).fallen).toMatchObject({ y: 0.25 });
    for (const bad of [null, 3, {}, { q: [0, 0, 0, 0], y: 0 }, { q: ['a', 0, 0, 1], y: 0 }, { q: [NaN, 0, 0, 1], y: 0 }])
      expect(read(bad).fallen).toBeUndefined();
    const s = Math.SQRT1_2;
    // On its back: it comes up over the edge it lies on.
    expect(uprightOf({ key: 'a', of: 'a', x: 0, z: -0.3, turn: 0, w: 1, d: 0.6, fallen: { q: [-s, 0, 0, s], y: 0.3 } })).toEqual({
      x: 0,
      z: 0,
      turn: 0,
    });
  });
});

describe('every piece as something with a weight', () => {
  it.each(['city', 'aldermere', 'glimmerfell', 'brassworks', 'farlight'])('stays where it stands when it is only woken: %s', (world) => {
    const loaded = world === 'city' ? content : loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, world, DEFAULT_MODS, DEFAULT_MODS)).content;
    const scenario = [...loaded.scenarios.all()].find((s) => s.id.startsWith(world))!;
    const game = Game.create(loaded, scenario.id, { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'home.arrange-where': 'anywhere', 'core-life.physics': 'real' } }); // prettier-ignore
    const ctrl = new WorldController(game);
    const room = ctrl.getRoomNow();
    const tumbling = ctrl.getTumbling();
    const bad: string[] = [];
    let tried = 0;
    expect(room).toBeTruthy();
    if (!room) return;
    for (const p of room.standing) {
      if (p.fixed || p.wall || p.hidden || (p.y ?? 0) > 0 || !Number.isFinite(heftOf(game, room.place, p).kg) || p.h < 0.12) continue;
      tried++;
      tumbling.fall({ key: p.key, how: 'hit', at: p, way: { x: 1, z: 0 }, j: 0 });
      ctrl.step(1 / 60, {});
      for (let i = 0; i < 60; i++) ctrl.step(1 / 60, {});
      const at = ctrl.getLooseThings().find((t) => t.kind === 'piece' && t.id === p.key);
      const q = at?.lie?.q;
      if (at && q) {
        const up = 1 - 2 * (q[0] ** 2 + q[2] ** 2);
        const far = Math.hypot(at.x + at.lie!.x - room.mid.x - p.x, at.z + at.lie!.z - room.mid.z - p.z);
        if (up < 0.995 || far > 0.03) bad.push(`${p.key} ${far.toFixed(3)} m, up ${up.toFixed(3)}`);
      } else bad.push(`${p.key} never woke`);
      tumbling.stop();
      ctrl.syncFromGame(false);
    }
    expect(bad).toEqual([]);
    expect(tried).toBeGreaterThan(2);
  });
});
