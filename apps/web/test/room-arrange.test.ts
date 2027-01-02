import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, groundPiles, putOnSurface, roomFurniture, roomLayout, toPiece, type RoomPiece } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { draftIn, plainPiece, type StandingPiece } from '../src/lib/world/arranged-room';
import { copyOf, freeFor, keepInside, movedWith, pieceAt, snapTo, warningsOf, type ArrangeSpace } from '../src/lib/world/room-arrange';
import { RoomArrangeState } from '../src/lib/world/room-arrange.svelte';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';
import { session } from '../src/lib/session.svelte';

// Nothing compiles the screens' state here; without a screen a plain value does the same.
vi.hoisted(() => {
  const plain = Object.assign((v?: unknown) => v, { raw: (v?: unknown) => v, snapshot: (v?: unknown) => v });
  const effect = Object.assign(() => {}, { root: () => () => {}, pre: () => {} });
  Object.assign(globalThis, { $state: plain, $derived: Object.assign((v?: unknown) => v, { by: (f: () => unknown) => f() }), $effect: effect });
});

const SPACE: ArrangeSpace = { w: 5, d: 4, inset: 0, doors: [{ x: 0, z: 2 }] };
const piece = (key: string, x: number, z: number, w = 1, d = 0.5, more: Partial<StandingPiece> = {}): StandingPiece => ({
  key,
  of: key,
  x,
  z,
  w,
  d,
  turn: 0,
  h: 0.8,
  label: key,
  ...more,
});

describe('where a piece may go', () => {
  it('stays inside the walls, also when it is turned', () => {
    expect(keepInside(piece('a', 9, -9), SPACE)).toEqual({ x: 2, z: -1.75 });
    const askew = keepInside(piece('a', 9, 0, 1, 0.5, { turn: 45 }), SPACE);
    expect(askew.x).toBeCloseTo(2.5 - (1.5 * Math.SQRT1_2) / 2, 2);
  });
  it('snaps to a wall, a neighbour and the grid, and says what it lines up with', () => {
    expect(snapTo(piece('a', -1.93, 0.52), [], SPACE)).toMatchObject({ x: -2, z: 0.5 });
    const next = snapTo(piece('a', 1.05, 0.04), [piece('b', 0, 0)], SPACE);
    expect(next).toMatchObject({ x: 1, z: 0 });
    expect(next.lines).toEqual([{ x: 0.5 }, { z: 0 }]);
  });
  it('keeps what hangs on its wall', () => {
    const p = piece('pic', 4, -2, 0.7, 0.05, { wall: 'back', y: 1.5 });
    expect(snapTo({ ...p, z: 1 }, [], SPACE)).toMatchObject({ z: 1 });
    expect(keepInside(p, SPACE)).toEqual({ x: 2.15, z: -2 });
  });
  it('takes along what stands on it', () => {
    const table = piece('table', 0, 0, 1.2, 0.8);
    const till = piece('till', 0.4, 0, 0.3, 0.3, { y: 0.8 });
    const moved = movedWith(table, { x: 1, z: 1, turn: 90 }, [table, till]);
    expect(moved.get('till')).toEqual({ x: 1, z: 0.6, turn: 90 });
  });
  it('finds room for another one without standing in anything', () => {
    const bed = piece('bed', 0, 0, 1.5, 2);
    const two = copyOf(bed, [bed], SPACE);
    expect(two.key).not.toBe('bed');
    expect(warningsOf([bed, two], { ...SPACE, doors: [] })).toEqual([]);
    expect(freeFor({ w: 1, d: 1 }, [], SPACE)).toMatchObject({ x: 0, z: 0, turn: 0 });
  });
});

describe('pointing at something', () => {
  const [low, tall] = [piece('low', 0, 1, 1, 0.5, { h: 0.4 }), piece('tall', 0, 0, 1, 0.5, { h: 2 })];
  it('finds what is in front, and a tall thing by its top', () => {
    const down = { from: { x: 0, y: 5, z: 5 }, to: { x: 0, y: -1, z: -1 } };
    expect(pieceAt([low, tall], { ...down, from: { x: 0, y: 5, z: 3.5 } })?.piece.key).toBe('tall');
    expect(pieceAt([low, tall], { ...down, from: { x: 0, y: 5, z: 5.8 } })?.piece.key).toBe('low');
    expect(pieceAt([low, tall], { ...down, from: { x: 2, y: 5, z: 5 } })).toBeNull();
    expect(pieceAt([{ ...tall, hidden: true }], { ...down, from: { x: 0, y: 5, z: 3.5 } })).toBeNull();
  });
});

describe('what is worth a word', () => {
  const said = (pieces: StandingPiece[]) => warningsOf(pieces, SPACE).map((w) => w.text);
  it('says when two stand in each other, but not a chair under a table', () => {
    expect(said([piece('A', 0, -1), piece('B', 0.5, -1)])).toEqual(['A and B stand in each other.']);
    expect(said([piece('table', 0, -1), piece('chair', 0.5, -1)])).toEqual([]);
  });
  it('says when a door is shut and when something is out of reach', () => {
    expect(said([piece('A', 0, 1.7)])).toContain('A stands in front of a door.');
    const wall = piece('wall', 0, 0, 5, 0.3);
    expect(said([wall, piece('bed', 0, -1.5)])).toEqual(['Nobody can get to bed.']);
  });
});

describe('arranging a room in the life itself', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const life = (where = 'anywhere') => {
    const game = Game.create(content, 'city.new-in-town', {
      seed: 7,
      player: { name: 'Alex', pronouns: 'they', age: 25 },
      options: { 'home.arrange-where': where },
    });
    session.game = game;
    const ctrl = new WorldController(game);
    const state = new RoomArrangeState();
    state.update(ctrl);
    return { game, ctrl, state };
  };
  afterEach(() => {
    session.game = null;
  });
  const look = (ctrl: WorldController) => ctrl.getRoomNow()!.standing;

  it('stands up what fell over, for good when one is done and not when it is called off', () => {
    const { game, ctrl, state } = life();
    const now = ctrl.getRoomNow()!;
    const chair = now.standing.find((p) => p.of === 'chair')!;
    const s = Math.SQRT1_2;
    const pieces = now.standing.map((p) => ({
      ...plainPiece(p),
      ...(p.key === chair.key ? { fallen: { q: [-s, 0, 0, s] as const, y: p.d / 2 } } : {}),
    }));
    game.emit('home.arrange', { place: now.place, room: now.room, layout: { w: now.w, d: now.d, pieces } } as never);
    ctrl.syncFromGame(true);
    const saved = () => roomLayout(game.world, now.place, now.room)!.pieces.find((p) => p.key === chair.key)!;
    expect(saved().fallen).toBeDefined();
    expect(state.start()).toBeNull();
    expect(state.pieces.find((p) => p.key === chair.key)!.fallen).toBeUndefined();
    state.cancel();
    expect(saved().fallen).toBeDefined();
    ctrl.syncFromGame(false);
    expect(state.start()).toBeNull();
    expect(state.done()).toBe(true);
    expect(saved().fallen).toBeUndefined();
  });
  it('shows a draft, and nothing is left of it when it is called off', () => {
    const { game, ctrl, state } = life();
    const events = game.log.length;
    const before = JSON.stringify(look(ctrl));
    expect(state.start()).toBeNull();
    const one = state.pieces.find((p) => !p.fixed && !p.wall && p.h > 0.3)!;
    state.select(one.key);
    ctrl.syncFromGame(false);
    expect(
      ctrl
        .getLooseThings()
        .filter((t) => t.kind === 'piece')
        .map((t) => t.id),
    ).toContain(one.key);
    state.moveTo({ x: 0, z: 0 });
    const held = ctrl.getLooseThings().find((t) => t.kind === 'piece' && t.id === one.key)!;
    const { mid } = ctrl.getRoomNow()!;
    expect([held.x, held.z]).toEqual([mid.x + state.pose!.x, mid.z + state.pose!.z]);
    state.cancel();
    ctrl.syncFromGame(false);
    expect(JSON.stringify(look(ctrl))).toBe(before);
    expect(game.log.length).toBe(events);
    expect(draftIn(game.world)).toBeUndefined();
  });

  it('saves it all with one event, and the room stands like that from then on', () => {
    const { game, ctrl, state } = life();
    state.start();
    const one = state.pieces.find((p) => !p.fixed && !p.wall && p.h > 0.3)!;
    state.select(one.key);
    state.moveTo({ x: 0.25, z: 0.1, turn: 45 });
    state.copy();
    const copy = state.selected!;
    state.undo();
    expect(state.pieces.some((p) => p.key === copy)).toBe(false);
    state.redo();
    const { place, room } = state;
    const at = game.log.length;
    expect(state.done()).toBe(true);
    expect(
      game.log
        .slice(at)
        .filter((e) => e.type.startsWith('home.'))
        .map((e) => e.type),
    ).toEqual(['home.arrange']);
    expect(state.active).toBe(false);
    const saved = roomLayout(game.world, place, room)!;
    expect(saved.pieces.find((p: RoomPiece) => p.key === one.key)).toMatchObject({ x: 0.25, z: 0.1, turn: 45 });
    ctrl.syncFromGame(false);
    expect(look(ctrl).find((p) => p.key === one.key)).toMatchObject({ x: 0.25, z: 0.1, turn: 45 });
    expect(look(ctrl).some((p) => p.key === copy)).toBe(true);
    expect(Game.replay(game.content, game.log).world.flags.roomLayouts).toEqual(game.world.flags.roomLayouts);
    // And back to how it was by itself.
    state.start();
    expect(state.arranged).toBe(true);
    state.reset();
    expect(roomLayout(game.world, place, room)).toBeUndefined();
  });

  it('takes along what lies on a table', () => {
    const { game, ctrl, state } = life();
    game.give(game.player.id, 'apple', 1);
    const top = ctrl.getSurfaces()[0]!;
    ctrl.goTo(top.x, top.z + top.d / 2 + 0.4);
    recordWorldPosition(game);
    expect(putOnSurface(game, top, 'apple', ctrl.getPlayer())).toBeNull();
    ctrl.syncFromGame(false);
    const pile = groundPiles(game).find((p) => p.up)!;
    state.start();
    const { mid } = ctrl.getRoomNow()!;
    const table = pieceAt(state.pieces, { from: { x: pile.x! - mid.x, y: 3, z: pile.z! - mid.z }, to: { x: 0, y: -1, z: 0 } })!.piece;
    const off = { x: pile.x! - mid.x - table.x, z: pile.z! - mid.z - table.z };
    state.select(table.key);
    state.moveTo({ x: table.x + 0.3, z: table.z - 0.2 });
    const moved = state.pose!;
    const live = ctrl.getLooseThings().find((t) => t.kind === 'item' && t.id === pile.id)!;
    expect(live.x).toBeCloseTo(mid.x + moved.x + off.x, 2);
    expect(state.done()).toBe(true);
    const after = groundPiles(game).find((p) => p.id === pile.id)!;
    expect(after.x).toBeCloseTo(mid.x + moved.x + off.x, 2);
    expect(after.z).toBeCloseTo(mid.z + moved.z + off.z, 2);
  });

  it('buys what is added and packs up what is taken out', () => {
    const { game, ctrl, state } = life();
    game.setStats(game.player.id, { money: 5000 });
    state.start();
    state.add({ id: 'side-table', label: 'Small side table', w: 0.5, d: 0.5, h: 0.56 });
    expect(state.bill!.total).toBeGreaterThan(0);
    const cost = state.bill!.total;
    const { place } = state;
    expect(state.done()).toBe(true);
    expect(game.stat(game.player.id, 'money')).toBe(5000 - cost);
    expect(roomFurniture(game, place).some((f) => f.id === 'side-table')).toBe(true);
    ctrl.syncFromGame(false);
    state.update(ctrl);
    state.start();
    state.select(state.pieces.find((p) => p.of === 'side-table')!.key);
    state.remove();
    expect(state.done()).toBe(true);
    expect(roomFurniture(game, place).some((f) => f.id === 'side-table')).toBe(false);
  });

  it('says why where it isn’t allowed, unless the world allows it anywhere', () => {
    for (const where of ['own', 'anywhere']) {
      const { game, ctrl, state } = life(where);
      const cafe = Object.values(game.world.places).find((p) => p.name === 'Bean & Bloom')!;
      game.emit('move', { who: game.player.id, to: cafe.id });
      ctrl.syncFromGame(true);
      state.update(ctrl);
      expect(game.player.location).toBe(cafe.id);
      expect(ctrl.getRoomNow()!.place).toBe(cafe.id);
      if (where === 'own') expect(state.start()).toContain('isn’t yours');
      else expect(state.start()).toBeNull();
      expect(state.active).toBe(where === 'anywhere');
      state.cancel();
    }
  });

  it('leaves nobody stuck in what was put down on top of them', () => {
    const { ctrl, state } = life();
    const { mid } = (state.start(), ctrl.getRoomNow()!);
    const me = ctrl.getPlayer();
    const one = state.pieces.filter((p) => !p.fixed && !p.wall && p.h > 0.4).sort((a, b) => b.w * b.d - a.w * a.d)[0]!;
    state.select(one.key);
    state.moveTo({ x: me.x - mid.x, z: me.z - mid.z });
    expect(state.done()).toBe(true);
    ctrl.syncFromGame(false);
    const from = { ...ctrl.getPlayer() };
    let far = 0;
    for (const [moveX, moveZ] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      for (let i = 0; i < 90; i++) ctrl.step(1 / 30, { moveX, moveZ });
      far = Math.max(far, Math.hypot(ctrl.getPlayer().x - from.x, ctrl.getPlayer().z - from.z));
    }
    expect(far).toBeGreaterThan(0.8);
  });

  it('lets nobody begin inside a table that stands where they come in', () => {
    const { game, ctrl } = life();
    const { mid, w, d, place, room } = ctrl.getRoomNow()!;
    const me = ctrl.getPlayer();
    const table = { key: 'table', of: 'long-table', x: me.x - mid.x, z: me.z - mid.z, w: 1.8, d: 1, turn: 0 };
    game.emit('home.arrange', { place, room, layout: { w, d, pieces: [table] } });
    const again = new WorldController(Game.load(content, JSON.parse(JSON.stringify(game.save()))).game);
    const on = toPiece({ ...table, x: mid.x + table.x, z: mid.z + table.z }, again.getPlayer().x, again.getPlayer().z);
    expect(Math.abs(on.x) < 0.9 && Math.abs(on.z) < 0.5).toBe(false);
    expect(again.getRoomNow()!.room).toBe(room);
  });
});
