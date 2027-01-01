import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const plain = Object.assign((v?: unknown) => v, { raw: (v?: unknown) => v, snapshot: (v?: unknown) => v });
  const effect = Object.assign(() => {}, { root: () => () => {}, pre: () => {} });
  Object.assign(globalThis, { $state: plain, $derived: Object.assign((v?: unknown) => v, { by: (f: () => unknown) => f() }), $effect: effect });
});

import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  BUILTIN_FURNITURE,
  modsForSetting,
  readRoomTemplate,
  ROOM_STARTERS,
  floorplanOfPlace,
  roomFurniture,
  roomLayout,
  roomsOfPlace,
  roomStartersOf,
  roomTemplate,
  type RoomTemplate,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { importCreatorFile } from '../src/lib/creator/creator-bundle';
import { createDefaultScene3DProject, parseScene3DProject } from '../src/lib/scene3d/scene3d-types';
import { creatorLibrary } from '../src/lib/creator/creator-library';
import { keepRoom, roomFile, roomOfRecord } from '../src/lib/creator/room-files';
import { session } from '../src/lib/session.svelte';
import type { StandingPiece } from '../src/lib/world/arranged-room';
import { supplyFor } from '../src/lib/world/room-addables';
import { keepInside, warningsOf, type ArrangeSpace } from '../src/lib/world/room-arrange';
import { RoomArrangeState } from '../src/lib/world/room-arrange.svelte';
import { setBelongings, useRoomTemplate, type RoomSupply } from '../src/lib/world/room-template-use';
import { buildInteriorZone, WorldController } from '../src/lib/world/world-controller';

const spaceOf = (t: RoomTemplate): ArrangeSpace => ({ w: t.layout.w, d: t.layout.d, inset: 0, doors: [{ x: 0, z: t.layout.d / 2 }] });
const free: RoomSupply = { thing: () => undefined, like: () => [], tall: () => 1, free: true };
const shop: RoomSupply = { ...free, free: false, like: (s) => (s === 'rug' ? [] : [{ id: `shop-${s}`, label: s, w: 1, d: 0.5, h: 1, hand: 0 }]) };
const standing = (key: string, of: string, more: Partial<StandingPiece> = {}): StandingPiece => ({
  key,
  of,
  x: 0,
  z: 0,
  w: 1,
  d: 0.5,
  turn: 0,
  h: 1,
  label: of,
  ...more,
});

describe('the rooms to start from', () => {
  it.each(ROOM_STARTERS.map((t) => [t.id, t] as const))('%s is a sound room', (_id, t) => {
    expect(readRoomTemplate(JSON.parse(JSON.stringify(t)))).toEqual({ template: t, notes: [] });
    for (const p of t.layout.pieces) expect(keepInside(p, spaceOf(t)), p.key).toEqual({ x: p.x, z: p.z });
    const used = useRoomTemplate(t, [], spaceOf(t), free);
    expect(used.left).toEqual([]);
    expect(used.pieces).toHaveLength(t.layout.pieces.length);
    expect(warningsOf(used.pieces, spaceOf(t))).toEqual([]);
  });
});

describe('a room from a file', () => {
  it('keeps nothing of the building and nothing that was put away', () => {
    const t = roomTemplate('a', 'A', {
      w: 4,
      d: 4,
      pieces: [standing('f', 'fireplace', { fixed: true }), standing('s', 'sofa', { hidden: true }), standing('b', 'bed')],
    });
    expect(t.layout.pieces.map((p) => p.key)).toEqual(['b']);
  });
  it('survives rubbish, and says what it is', () => {
    for (const raw of [
      null,
      3,
      'x',
      [],
      {},
      { format: 'lifesim-room' },
      { format: 'other', layout: { w: 4, d: 4, pieces: [] } },
      { version: 9, layout: {} },
    ])
      expect(readRoomTemplate(raw).template).toBeNull();
    const { template, notes } = readRoomTemplate({
      format: 'lifesim-room',
      id: '../x',
      name: '  \u0000Den ',
      layout: {
        w: 1e9,
        d: 4,
        pieces: [
          { of: 'sofa', x: 0, z: 0, w: 2, d: 1, fixed: true },
          { of: '__proto__' },
          { of: 'bed', x: 'a' },
          { of: 'desk', x: 1, z: 1, w: 1, d: 1 },
        ],
      },
      shapes: { __proto__: 'x', a: 3 },
      designs: [{ nonsense: true }],
    });
    expect(template).toMatchObject({ id: 'room', name: 'Den' });
    expect(template!.layout.pieces.map((p) => p.of)).toEqual(['desk']);
    expect(notes.length).toBeGreaterThan(0);
  });
  it('comes back from a file with its designs, and into the library', async () => {
    const design = structuredClone(BUILTIN_FURNITURE.starters()[0]!.design);
    const t = roomTemplate('den', 'Den', { w: 4, d: 4, pieces: [{ ...standing('mine', design.id, { own: true }) }] }, { designs: [design] });
    const { blob, filename } = roomFile(t);
    expect(filename).toBe('den.lifesim-room.json');
    const res = await importCreatorFile(filename, await blob.arrayBuffer());
    expect(res.errors).toEqual([]);
    expect(roomOfRecord(res.imported[0]!)?.designs?.[0]?.id).toBe(design.id);
    // Another one that happens to go by the same id doesn't take its place.
    const other = keepRoom({ ...t, name: 'Another den' });
    expect(other.id).not.toBe(res.imported[0]!.id);
    for (const r of creatorLibrary.byKind('room')) creatorLibrary.remove(r.id);
  });
});

describe('a saved room in another one', () => {
  const t = roomTemplate('t', 'T', {
    w: 4,
    d: 4,
    pieces: [standing('s', 'sofa', { z: 1.5, turn: 180 }), standing('b', 'bookcase', { x: -1.4, z: -1.7 }), standing('r', 'rug')],
  });
  const space = spaceOf(t);
  it('uses what is there first, buys the rest, and puts away what it has no place for', () => {
    const now = [
      standing('old-sofa', 'sofa', { x: 1 }),
      standing('tv', 'tv', { x: -1 }),
      standing('stove', 'fireplace', { fixed: true, x: 1.9, z: -1.9, w: 0.2, d: 0.2 }),
    ];
    const { pieces, left } = useRoomTemplate(t, now, space, shop);
    expect(left).toEqual([]);
    expect(pieces.find((p) => p.key === 'old-sofa')).toMatchObject({ z: 1.5, turn: 180 });
    expect(pieces.find((p) => p.key === 'old-sofa')!.own).toBeUndefined();
    expect(pieces.find((p) => p.of === 'shop-bookcase')).toMatchObject({ own: true, x: -1.4 });
    // Nobody sells those here, so it is simply there.
    expect(pieces.find((p) => p.of === 'rug')!.own).toBeUndefined();
    expect(pieces.find((p) => p.key === 'tv')).toMatchObject({ hidden: true });
    expect(pieces.find((p) => p.key === 'stove')).toMatchObject({ x: 1.9, fixed: true });
  });
  it('says what finds no room and what nobody knows here', () => {
    const big = roomTemplate('b', 'B', {
      w: 6,
      d: 6,
      pieces: [standing('bed', 'bed', { w: 2, d: 2 }), standing('x', 'mystery-thing', { own: true, x: 2 })],
    });
    const { left } = useRoomTemplate(big, [], { ...space, w: 1.5, d: 1.5 }, free);
    expect(left.map((l) => l.why).sort()).toEqual(expect.arrayContaining(['room']));
    expect(useRoomTemplate(big, [], { ...space, w: 6, d: 6 }, free).left).toEqual([{ name: expect.any(String), why: 'world' }]);
  });
  it('puts what would stand in the chimney beside it, and leaves it out when there is no room', () => {
    const now = [standing('chimney', 'fireplace', { fixed: true, x: -1.4, z: -1.7 })];
    const { pieces, left } = useRoomTemplate(t, now, space, free);
    expect(left).toEqual([]);
    const shelf = pieces.find((p) => p.of === 'bookcase')!;
    expect(shelf.z).toBeCloseTo(-1.7);
    expect(Math.abs(shelf.x + 1.4)).toBeGreaterThan(0.9);
    const wall = [standing('chimney', 'fireplace', { fixed: true, w: 4, d: 4 })];
    expect(useRoomTemplate(t, wall, space, free).left.map((l) => l.name)).toContain('Bookcase');
  });
});

describe('in the life itself', () => {
  const begin = (setting: string, options: Record<string, unknown> = {}) => {
    const { content } = loadMods(BUNDLED_MODS, setting === 'city' ? DEFAULT_MODS : modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
    const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
    const game = Game.create(content, setting === 'city' ? 'city.new-in-town' : sc.id, {
      seed: 7,
      player: { name: 'Alex', pronouns: 'they', age: 25 },
      options: { 'home.arrange-where': 'anywhere', ...options } as never,
    });
    session.game = game;
    const ctrl = new WorldController(game);
    const state = new RoomArrangeState();
    state.update(ctrl);
    return { game, ctrl, state };
  };
  afterEach(() => void (session.game = null));

  it('shows one total, can leave gaps, and is saved as it is shown', () => {
    const { game, ctrl, state } = begin('city');
    game.setStats(game.player.id, { money: 9000 });
    expect(state.start()).toBeNull();
    const before = state.pieces.length;
    state.use(roomStartersOf(game.content).find((t) => t.id === 'quiet-bedroom')!);
    const { total } = state.bill!;
    expect(total).toBeGreaterThan(0);
    const whole = state.pieces.filter((p) => !p.hidden).length;
    state.leaveGaps();
    expect(state.bill!.total).toBe(0);
    expect(state.pieces.filter((p) => !p.hidden).length).toBeLessThan(whole);
    state.undo();
    expect(state.bill!.total).toBe(total);
    const { place, room } = state;
    expect(state.done()).toBe(true);
    expect(game.stat(game.player.id, 'money')).toBe(9000 - total);
    expect(roomLayout(game.world, place, room)!.pieces.some((p) => p.of === 'bed' || p.own)).toBe(true);
    expect(Game.replay(game.content, game.log).world.flags.roomLayouts).toEqual(game.world.flags.roomLayouts);
    ctrl.syncFromGame(false);
    state.update(ctrl);
    state.start();
    // And kept from there, it is the same room again, for nothing.
    const kept = state.template('again', 'Again')!;
    state.use(kept);
    expect(state.bill!.total).toBe(0);
    expect(before).toBeGreaterThan(0);
    state.cancel();
  });

  it.each(['aldermere', 'city'])('every starter room can be used in %s', (setting) => {
    const { game, state } = begin(setting);
    expect(state.start()).toBeNull();
    for (const t of ROOM_STARTERS) {
      state.use(t);
      expect(state.bill!.unknown, t.id).toEqual([]);
      expect(
        state.pieces.every((p) => (Number.isFinite(p.h) && p.h > 0) || p.hidden),
        t.id,
      ).toBe(true);
      state.undo();
    }
    expect(supplyFor(game, state.place).tall('bed', 1.5, 2)).toBeGreaterThan(0.2);
    state.cancel();
    expect(roomFurniture(game, state.place).filter((f) => f.key)).toEqual([]);
  });
});

describe('a saved room as the set of a scene', () => {
  it('furnishes another room, with somewhere to lie, and owes nothing to anybody', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const game = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    const place = game.world.places[game.char(game.player.id).homeId!]!;
    const room = roomsOfPlace(place).find((r) => r.id.startsWith('living'))!;
    const fp = floorplanOfPlace(place)?.rooms.find((r) => r.room.id === room.id);
    const t = ROOM_STARTERS.find((s) => s.id === 'quiet-bedroom')!;
    const zone = (set: RoomTemplate) =>
      buildInteriorZone(place, room, fp, [], null, [], undefined, undefined, undefined, undefined, setBelongings(set));
    const kinds = (set: RoomTemplate) => zone(set).plan!.props.map((p) => p.kind as string);
    expect(kinds(t)).toEqual(expect.arrayContaining(['bed', 'desk', 'nightstand', 'wardrobe']));
    expect(kinds(t)).not.toContain('sofa');
    // What was bought there is only its shape here, and a design comes along.
    const design = { ...structuredClone(BUILTIN_FURNITURE.starters()[0]!.design), id: 'mine' };
    const own = roomTemplate(
      'o',
      'O',
      {
        w: 4,
        d: 4,
        pieces: [standing('a', 'some-shop-sofa', { own: true, w: 1.9, d: 0.9 }), standing('b', 'mine', { own: true, z: 1.4, w: 0.5, d: 0.5 })],
      },
      { shapes: { 'some-shop-sofa': 'sofa' }, designs: [design] },
    );
    expect(kinds(own)).toEqual(expect.arrayContaining(['sofa', 'design']));
  });
  it('is kept in the scene file, and read with care', () => {
    const project = { ...createDefaultScene3DProject({} as never), set: ROOM_STARTERS[0]! };
    expect(parseScene3DProject(JSON.stringify(project)).set).toEqual(ROOM_STARTERS[0]);
    expect(parseScene3DProject(JSON.stringify({ ...project, set: { format: 'lifesim-room', layout: 'x' } })).set).toBeUndefined();
  });
});

describe('stairs in the room', () => {
  const room = (setting: string) => {
    const { content } = loadMods(BUNDLED_MODS, setting === 'city' ? DEFAULT_MODS : modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS));
    const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
    const game = Game.create(content, sc.id, {
      seed: 11,
      player: { name: 'Kai', age: 26, pronouns: 'she' },
      options: { 'home.arrange-where': 'anywhere' },
    });
    return { game, now: new WorldController(game).getRoomNow()! };
  };
  it.each([
    ['city', 'cosy-living', 1],
    ['aldermere', 'hall-of-the-manor', 1],
    // Here they have a strip of their own beside the room.
    ['farlight', 'mess-table', 0],
  ])('a room in %s knows where they are, and nothing of %s is put into them', (setting, id, flights) => {
    const { game, now } = room(setting);
    const stairs = now.built.filter((b) => !b.way);
    expect(stairs).toHaveLength(flights);
    for (const b of stairs) {
      expect(Math.abs(b.x) + b.w / 2).toBeLessThanOrEqual(now.w / 2 + 0.01);
      expect(Math.abs(b.z) + b.d / 2).toBeLessThanOrEqual(now.d / 2 + 0.01);
    }
    // What the town itself puts there never stands in them.
    expect(warningsOf(now.standing, now).filter((w) => w.id.startsWith('built:'))).toEqual([]);
    const t = ROOM_STARTERS.find((x) => x.id.endsWith(id))!;
    const used = useRoomTemplate(t, now.standing, now, supplyFor(game, now.place));
    expect(used.left).toEqual([]);
    expect(warningsOf(used.pieces.filter((p) => !p.hidden), now).filter((w) => !/^(reach|door):/.test(w.id))).toEqual([]); // prettier-ignore
  });
  it('keeps the hearth of an old house, which stands where others have a television', () => {
    const { game, now } = room('aldermere');
    const hearth = now.standing.find((p) => p.label === 'Fireplace')!;
    expect(hearth).toMatchObject({ of: 'tv', fixed: true });
    const t = ROOM_STARTERS.find((x) => x.id.endsWith('cosy-living'))!;
    expect(t.layout.pieces.some((p) => p.of === 'tv')).toBe(true);
    const used = useRoomTemplate(t, now.standing, now, supplyFor(game, now.place));
    expect(used.pieces.filter((p) => p.of === 'tv')).toEqual([hearth]);
    expect(used.left).toContainEqual({ name: 'TV', why: 'world' });
    expect(room('city').now.standing.find((p) => p.of === 'tv')).toMatchObject({ label: 'TV' });
    expect(room('city').now.standing.find((p) => p.of === 'tv')!.fixed).toBeUndefined();
  });
  it('says so when something is put there by hand', () => {
    const space = { ...spaceOf(ROOM_STARTERS[0]!), doors: [], built: [{ x: -1, z: 0, w: 1, d: 2, label: 'Stairs' }, { x: -1, z: 1.4, w: 1, d: 0.8, label: 'Stairs', way: true }] }; // prettier-ignore
    const text = (x: number, z: number) => warningsOf([standing('a', 'bookcase', { x, z, label: 'Bookcase' })], space).map((w) => w.text);
    expect(text(-1, 0)).toEqual(['Bookcase stands in the stairs.']);
    expect(text(-1, 1.5)).toEqual(['Bookcase stands in the way to the stairs.']);
    expect(text(1, 0)).toEqual([]);
  });
});
